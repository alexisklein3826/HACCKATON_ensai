import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")  # clés Gmail / push / Google (non versionnées)

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.db import init_db
from app.services.reminders import reminders_loop
from app.routers import auth, calendar, chat, collab, events, exams, files, groups, personal, profiles, projects, push, setback


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    task = asyncio.create_task(reminders_loop())  # rappels automatiques (toutes les 10 min)
    yield
    task.cancel()


app = FastAPI(title="Confluence API", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (auth.router, events.router, groups.router, projects.router, files.router, personal.router, profiles.router,
          chat.router, push.router, collab.router, exams.router, calendar.router, setback.router):
    app.include_router(r, prefix="/api")


@app.get("/api/health")
def health():
    return {"status": "ok"}
