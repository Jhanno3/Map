# Weather-Aware Truck Routing

React + Django web app that helps a truck driver choose the safest route based on weather, load weight and travel time.

Built with Spec-Driven Development: see [`SDD/`](SDD/) for the constitution, spec, clarifications, plan and tasks.

> Work in progress.

## Local development

Requirements: Python 3.12, Node 20+, Docker.

```bash
# Database
docker compose up -d db

# Backend  →  http://localhost:8000/api/v1/health
cd backend
python -m venv .venv
.venv/Scripts/activate            # Windows (macOS/Linux: source .venv/bin/activate)
pip install -e ".[dev]"
cp .env.example .env
python manage.py migrate
python manage.py createcachetable
python manage.py runserver

# Frontend  →  http://localhost:5173
cd frontend
npm install
cp .env.example .env
npm run dev
```

## Checks

```bash
# backend/
ruff check . && ruff format --check . && mypy . && lint-imports && pytest --cov
# frontend/
npm run lint && npm run typecheck && npm run test
```
