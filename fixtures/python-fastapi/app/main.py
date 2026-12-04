from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from sqlalchemy import text

from .db import engine

app = FastAPI(title="Inventory API")


@app.get("/items")
def list_items(limit: int = 50):
    with engine.connect() as conn:
        rows = conn.execute(
            text("SELECT id, sku, quantity FROM items ORDER BY id LIMIT :limit"),
            {"limit": limit},
        )
        return [dict(row._mapping) for row in rows]


@app.websocket("/ws")
async def stock_updates(websocket: WebSocket):
    await websocket.accept()
    try:
        while True:
            message = await websocket.receive_text()
            await websocket.send_text(f"ack: {message}")
    except WebSocketDisconnect:
        pass
