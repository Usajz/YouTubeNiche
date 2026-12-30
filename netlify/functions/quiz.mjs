import { Pool } from "@neondatabase/serverless";
import quiz from "../../quiz-api.js";

function adapter(client, lock = "") {
  return {
    lock,
    async query(sql, ...params) {
      let position = 0;
      const statement = sql.replace(/\?/g, () => "$" + ++position);
      return (await client.query(statement, params)).rows;
    }
  };
}

export const config = {
  path: ["/api/daily", "/api/practice", "/api/report", "/api/moderation"]
};

export default async function (request) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return Response.json("Baza gry nie jest jeszcze skonfigurowana.", {
      status: 503, headers: { "Cache-Control": "no-store" }
    });
  }

  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  const db = {
    ...adapter(pool),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work(adapter(client, " FOR UPDATE"));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
  };

  try {
    return await quiz.handleQuiz(request, db, { moderatorToken: process.env.QUIZ_MODERATOR_TOKEN });
  } finally {
    await pool.end();
  }
}
