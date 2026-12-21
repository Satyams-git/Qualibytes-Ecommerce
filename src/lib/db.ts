import mongoose from "mongoose";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var mongoose: MongooseCache | undefined;
}

/*
 * Reuse one connection across requests (and across hot reloads in dev).
 */
const cached: MongooseCache = global.mongoose || { conn: null, promise: null };
global.mongoose = cached;

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (uri) return uri;

  // A local fallback is convenient for `npm run dev`, but in production a
  // missing variable must fail loudly instead of silently using localhost.
  if (process.env.NODE_ENV === "production") {
    throw new Error("MONGODB_URI is not set");
  }
  return "mongodb://localhost:27017/easyshop";
}

async function dbConnect() {
  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(getMongoUri(), { bufferCommands: false });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  return cached.conn;
}

export default dbConnect;
