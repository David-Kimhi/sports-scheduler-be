import { GAMES_COLL_NAME, SPORT } from "../config/index.js";
import { closeMongo, getDb } from "../infra/mongo.js";

const games = (await getDb(SPORT)).collection(GAMES_COLL_NAME);
await games.createIndex({
    "league.id": 1,
    "fixture.date": 1
  });

  await games.createIndex({
    "teams.home.id": 1,
    "fixture.date": 1
  });

  await games.createIndex({
    "teams.away.id": 1,
    "fixture.date": 1
  });

  await games.createIndex({
    "league.country": 1,
    "fixture.date": 1
  });

  await closeMongo()


