"""
Grant CREATE privilege on the public schema to portfolio_app.
Run once with the Supabase service_role (postgres) credentials.
Usage: python grant_schema.py <service_role_password>
"""
import asyncio
import sys
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
import ssl
from pathlib import Path

ca_cert = str(Path(__file__).parent / "certs" / "supabase-pooler-root-2021.crt")
ssl_ctx = ssl.create_default_context(cafile=ca_cert)
ssl_ctx.check_hostname = True
ssl_ctx.verify_mode = ssl.CERT_REQUIRED

# The project ref is extracted from the pooler hostname
# Host pattern: aws-0-eu-west-1.pooler.supabase.com
# Direct DB host: db.<project_ref>.supabase.co
# The project ref from the pooler URL user: portfolio_app.odaufdpomcwaqckaeeng -> ref = odaufdpomcwaqckaeeng
PROJECT_REF = "odaufdpomcwaqckaeeng"
PASSWORD = sys.argv[1] if len(sys.argv) > 1 else ""

if not PASSWORD:
    print("Usage: python grant_schema.py <postgres_password>")
    print("Get it from: Supabase Dashboard -> Project Settings -> Database -> Database password")
    sys.exit(1)

# Use the direct connection (not pooler) for DDL with postgres superuser
url = f"postgresql+asyncpg://postgres:{PASSWORD}@db.{PROJECT_REF}.supabase.co:5432/postgres"

async def grant():
    e = create_async_engine(url, connect_args={"timeout": 10})
    async with e.connect() as c:
        await c.execute(text("GRANT CREATE ON SCHEMA public TO portfolio_app"))
        await c.execute(text("GRANT USAGE ON SCHEMA public TO portfolio_app"))
        await c.commit()
        print("Granted CREATE and USAGE on public schema to portfolio_app")
        r = await c.execute(text("SELECT has_schema_privilege('portfolio_app', 'public', 'CREATE')"))
        print("Verified CREATE privilege:", r.fetchone())

asyncio.run(grant())
