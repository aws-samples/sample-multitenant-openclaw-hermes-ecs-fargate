# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""OpenClaw Multi-Tenant Provisioning Service."""
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import os

from app.routers import health, auth_router, tenants, oidc

app = FastAPI(title="OpenClaw Workshop", version="0.1.0")

# No CORS middleware: the page and the API are served from the same origin
# (CloudFront), and the API authenticates with a bearer token, not cookies.

# API routes
app.include_router(health.router)
app.include_router(auth_router.router)
app.include_router(tenants.router)
app.include_router(oidc.router)

# Serve React SPA static files
static_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "static")
if os.path.isdir(static_dir):
    app.mount("/assets", StaticFiles(directory=os.path.join(static_dir, "assets")), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        """Serve React SPA - all non-API routes return index.html."""
        root = os.path.realpath(static_dir)
        file_path = os.path.realpath(os.path.join(root, full_path))
        if file_path.startswith(root + os.sep) and os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(static_dir, "index.html"))
