import { MongoClient, Db } from "mongodb";

const uri = process.env.MONGODB_URI || "";
const dbName = process.env.MONGODB_DB_NAME || "prakash_cloth_store";

declare global {
  // eslint-disable-next-line no-var
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

let client: MongoClient | null = null;

export async function connectToMongoDB(): Promise<MongoClient> {
  if (!uri) {
    throw new Error("MONGODB_URI is not set in frontend/.env.local");
  }
  if (!global._mongoClientPromise) {
    client = new MongoClient(uri);
    global._mongoClientPromise = client.connect();
  }
  return global._mongoClientPromise;
}

export async function getMongoDb(): Promise<Db> {
  const connected = await connectToMongoDB();
  return connected.db(dbName);
}

export async function disconnectFromMongoDB(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    global._mongoClientPromise = undefined;
  }
}
