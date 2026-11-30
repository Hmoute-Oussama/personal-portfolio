"""
Run after executing supabase_migration.sql in the SQL editor.
This tells Alembic the database is already at the latest migration version.
"""
import asyncio
import os
os.chdir(os.path.dirname(__file__))

import subprocess, sys
result = subprocess.run(
    [sys.executable, "-m", "alembic", "stamp", "head"],
    capture_output=True, text=True
)
print(result.stdout)
print(result.stderr)
print("Exit code:", result.returncode)
