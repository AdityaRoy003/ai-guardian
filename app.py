"""Entrypoint launcher for the AI Guardian FastAPI + 3D Spatial Command UI."""
import os
import uvicorn


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8080"))
    uvicorn.run("server:app", host="127.0.0.1", port=port, reload=False)
