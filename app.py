import os, re
from bson import ObjectId
from dotenv import load_dotenv
from flask import Flask, jsonify, request
from pymongo import MongoClient

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
client = MongoClient(os.getenv("MONGO_URI", "mongodb://127.0.0.1:27017/expense_tracker"))
expenses = client.get_default_database()["expenses"]
app = Flask(__name__)

@app.get("/summary")
def summary():
    user = request.args.get("user", "")
    if not ObjectId.is_valid(user):
        return jsonify(error="Invalid user"), 400
    mine = {"userId": ObjectId(user)}
    match = dict(mine)
    month = request.args.get("month", "")
    if re.fullmatch(r"\d{4}-\d{2}", month):
        match["date"] = {"$regex": f"^{month}"}
    rows = list(expenses.aggregate([
        {"$match": match},
        {"$group": {"_id": "$category", "total": {"$sum": "$amount"}}},
        {"$sort": {"total": -1}},
    ]))
    trend = list(expenses.aggregate([
        {"$match": mine},
        {"$group": {"_id": {"$substrBytes": ["$date", 0, 7]}, "total": {"$sum": "$amount"}}},
        {"$sort": {"_id": -1}},
        {"$limit": 6},
    ]))
    return jsonify(
        total=round(sum(r["total"] for r in rows), 2),
        categories=[{"name": r["_id"], "total": round(r["total"], 2)} for r in rows],
        trend=[{"month": r["_id"], "total": round(r["total"], 2)} for r in reversed(trend)],
    )

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5001)