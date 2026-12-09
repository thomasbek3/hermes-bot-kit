"""Tests for the v2 doctrine: structure allowed for 3+ part answers, and the
backfill hook upgrading Bot Chats whose frozen prompt still holds v1."""

from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

PLUGIN_DIR = Path(__file__).resolve().parents[1]

# The doctrine as v1.x shipped it: what old Bot Chats have baked in.
V1_DOCTRINE = """## Texting register

This chat is a texting thread, not a document. Reply the way a sharp, warm
human texts:

- Default reply: 1-2 short sentences. If nothing needs more, stay under 25 words.
- No headers, no bullet lists, no numbered sections in chat replies. Plain sentences."""


def _load_plugin():
    spec = importlib.util.spec_from_file_location(
        "texting_style_plugin_v2", PLUGIN_DIR / "__init__.py"
    )
    mod = importlib.util.module_from_spec(spec)
    sys.modules["texting_style_plugin_v2"] = mod
    spec.loader.exec_module(mod)
    return mod


plugin = _load_plugin()


class _Cursor:
    def __init__(self, row):
        self._row = row

    def fetchone(self):
        return self._row


class _Conn:
    def __init__(self, values):
        self._values = values

    def execute(self, sql, params):
        column = sql.split("SELECT ", 1)[1].split(" FROM", 1)[0].strip()
        if column not in self._values:
            return _Cursor(None)
        return _Cursor((self._values[column],))

    def close(self):
        pass


class _Ctx:
    def __init__(self):
        self.hooks = {}
        self.section = None

    def get_config(self, key, default=None):
        return default

    def register_system_prompt_section(self, name, fn, **kwargs):
        self.section = fn

    def register_hook(self, name, fn):
        self.hooks[name] = fn


class DoctrineV2Tests(unittest.TestCase):
    def setUp(self):
        plugin._db_for_session.clear()
        self.ctx = _Ctx()
        plugin.register(self.ctx)
        self.backfill = self.ctx.hooks["pre_llm_call"]
        p = patch.object(
            plugin, "_candidate_dbs", return_value=[Path("/nonexistent/state.db")]
        )
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(plugin._db_for_session.clear)

    def _db(self, system_prompt):
        values = {"title": "Bot Chat", "system_prompt": system_prompt}
        return patch.object(
            plugin.sqlite3, "connect", side_effect=lambda *a, **k: _Conn(values)
        )

    def test_doctrine_is_versioned_and_allows_structure(self):
        d = plugin.DOCTRINE
        self.assertTrue(d.startswith("## Texting register (v2)\n"))
        self.assertIn("3 or more parts", d)
        self.assertIn("**bold labels**", d)
        self.assertIn("bullets", d)
        self.assertIn("inline `code`", d)
        self.assertIn("No big headings", d)
        self.assertNotIn("no bullet lists", d.lower())
        # Kept rules
        self.assertIn("1-2 short sentences", d)
        self.assertIn("Quick ack first", d)
        self.assertIn("Go long ONLY when", d)
        self.assertIn("texting-style plugin", d)
        self.assertLess(len(d), 4000)

    def test_v2_injected_over_old_baked_doctrine_in_stored_prompt(self):
        with self._db("You are a bot.\n\n" + V1_DOCTRINE):
            result = self.backfill(session_id="old1")
        self.assertIsInstance(result, dict)
        ctx = result["context"]
        self.assertIn(plugin.DOCTRINE, ctx)
        self.assertIn("replace any earlier", ctx)
        self.assertLess(ctx.index("replace any earlier"), ctx.index("## Texting register (v2)"))

    def test_v2_injected_over_old_doctrine_in_first_system_message(self):
        history = [{"role": "system", "content": V1_DOCTRINE}]
        with self._db(""):
            result = self.backfill(session_id="old2", conversation_history=history)
        self.assertIsInstance(result, dict)
        self.assertIn("## Texting register (v2)", result["context"])

    def test_silent_when_v2_baked_in_stored_prompt(self):
        with self._db("You are a bot.\n\n" + plugin.DOCTRINE):
            self.assertIsNone(self.backfill(session_id="new1"))

    def test_silent_when_v2_in_first_system_message(self):
        history = [{"role": "system", "content": plugin.DOCTRINE}]
        with self._db(V1_DOCTRINE):
            self.assertIsNone(
                self.backfill(session_id="new2", conversation_history=history)
            )

    def test_section_renders_v2(self):
        with self._db(""):
            text = self.ctx.section({"session_id": "sec1"})
        self.assertTrue(text.startswith("## Texting register (v2)"))
        self.assertNotIn("replace any earlier", text)


if __name__ == "__main__":
    unittest.main()
