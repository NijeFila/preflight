use axum::{extract::State, routing::get, Json, Router};
use serde::Serialize;
use sqlx::{postgres::PgPoolOptions, PgPool};

#[derive(Serialize, sqlx::FromRow)]
struct Order {
    id: i64,
    total_cents: i64,
}

async fn health() -> &'static str {
    "ok"
}

async fn list_orders(State(pool): State<PgPool>) -> Json<Vec<Order>> {
    let orders = sqlx::query_as::<_, Order>("SELECT id, total_cents FROM orders ORDER BY id LIMIT 50")
        .fetch_all(&pool)
        .await
        .unwrap_or_default();
    Json(orders)
}

#[tokio::main]
async fn main() {
    let database_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await
        .expect("could not connect to the database");

    let app = Router::new()
        .route("/health", get(health))
        .route("/orders", get(list_orders))
        .with_state(pool);

    let listener = tokio::net::TcpListener::bind("0.0.0.0:8080").await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
