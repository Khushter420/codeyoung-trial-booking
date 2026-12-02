import { JsonRepository } from "../repositories/json-repository.js";

const file = process.env.DATA_FILE || "./data/local-db.json";
await new JsonRepository(file, "./data/seed.json").initialize();
console.log(`Initialized ${file}`);
