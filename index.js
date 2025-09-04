import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import { UserModel } from "./models/index.js";
import NodeCache from "node-cache";
import { LRUCache } from "lru-cache";

dotenv.config();

const app = express();
app.use(express.json());

// Initialize caches
const ttlCache = new NodeCache({ stdTTL: 60, checkperiod: 120 });
const lruCache = new LRUCache({ max: 500, ttl: 1000 * 60 });

mongoose.connect(process.env.MONGODB_URI);

// ============================================================================
// OPTIMIZATION 1: INDEXING DEMO
// ============================================================================

// Single endpoint that shows indexing impact
app.get("/api/users/indexing-demo", async (req, res) => {
  const startTime = Date.now();
  const { role, age, theme, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
  const filter = {};
  
  // Build filter based on query parameters
  if (role) filter.role = role;
  if (age) filter["profile.age"] = parseInt(age);
  if (theme) filter["profile.preferences.theme"] = theme;
  
  // Build sort object
  const sort = {};
  if (sortBy === 'createdAt') {
    sort.createdAt = sortOrder === 'desc' ? -1 : 1;
  } else if (sortBy === 'age') {
    sort["profile.age"] = sortOrder === 'desc' ? -1 : 1;
  }
  
  // Check if indexes are enabled by looking at the model's indexes
  const indexes = UserModel.schema.indexes();
  const hasRoleIndex = indexes.some(index => 
    index[0] && index[0].role === 1
  );
  
  const users = await UserModel.find(filter).sort(sort).limit(100).lean();
  
  const endTime = Date.now();
  const executionTime = endTime - startTime;
  
  res.json({
    count: users.length,
    executionTime: `${executionTime}ms`,
    indexing: {
      enabled: hasRoleIndex,
      indexes: indexes.map(index => index[0]),
      note: hasRoleIndex 
      ? "✅ Indexes enabled - optimized queries" 
      : "⚠️ No indexes - full collection scan (uncomment indexes in models/index.js and restart server)"
    },
    instructions: hasRoleIndex 
      ? "Indexes are working! Try different queries to see the performance."
      : "To enable indexes: 1) Uncomment lines 46-48 in models/index.js, 2) Restart server, 3) Test again",
    exampleQueries: {
      "Role + Age": "?role=admin&age=25",
      "Role + Theme": "?role=user&theme=dark", 
      "Role + Sort": "?role=admin&sortBy=createdAt&sortOrder=desc",
      "Age + Role": "?age=30&role=admin",
      "Complex": "?role=user&age=25&theme=light&sortBy=age&sortOrder=desc"
    },
    data: users
  });
});

// ============================================================================
// OPTIMIZATION 2: PROJECTION DEMO
// ============================================================================

// BEFORE: Full document projection (slow)
app.get("/api/users/full-projection", async (req, res) => {
  const startTime = Date.now();
  const { role, limit = 2000 } = req.query;
  const filter = role ? { role } : {};
  
  const users = await UserModel.find(filter)
    .limit(parseInt(limit))
    .lean();
  
  const endTime = Date.now();
  res.json({
    executionTime: `${endTime - startTime}ms`,
    note: "Full document projection - all fields returned",
    data: users,
    count: users.lengthå
  });
});

// AFTER: Selective field projection (fast)
app.get("/api/users/selective-projection", async (req, res) => {
  const startTime = Date.now();
  const { role, limit = 2000, fields = "name,email,role" } = req.query;
  const filter = role ? { role } : {};
  
  // Whitelist allowed fields for security
  const ALLOWED_FIELDS = new Set(["name", "email", "role", "profile.age", "createdAt"]);
  const requestedFields = fields.split(",").map(field => field.trim()).filter(f => ALLOWED_FIELDS.has(f));
  const projection = requestedFields.length ? requestedFields.join(" ") : "name email role";
  
  const users = await UserModel.find(filter, projection)
    .limit(parseInt(limit))
    .lean();
  
  const endTime = Date.now();
  res.json({
    executionTime: `${endTime - startTime}ms`,
    note: `Selective projection - only ${projection} fields returned`,
    data: users,
    count: users.length,
  });
});

// ============================================================================
// OPTIMIZATION 3: PARALLEL I/O DEMO
// ============================================================================

// BEFORE: Sequential I/O (slow)
app.get("/api/users/sequential", async (req, res) => {
  const startTime = Date.now();
  const { role } = req.query;
  const filter = role ? { role } : {};
  
  // Simulate sequential database calls
  const users = await UserModel.find(filter).lean();
  const userCount = await UserModel.countDocuments(filter);
  const adminCount = await UserModel.countDocuments({ role: "admin" });
  
  const endTime = Date.now();
  res.json({
    stats: {
      totalUsers: userCount,
      adminUsers: adminCount,
      regularUsers: userCount - adminCount
    },
    executionTime: `${endTime - startTime}ms`,
    note: "Sequential I/O - one query at a time",
    data: users
  });
});

// AFTER: Parallel I/O (fast)
app.get("/api/users/parallel", async (req, res) => {
  const startTime = Date.now();
  const { role } = req.query;
  const filter = role ? { role } : {};
  
  // Execute all queries in parallel
  const [users, userCount, adminCount] = await Promise.all([
    UserModel.find(filter).lean(),
    UserModel.countDocuments(filter),
    UserModel.countDocuments({ role: "admin" })
  ]);
  
  const endTime = Date.now();
  res.json({
    stats: {
      totalUsers: userCount,
      adminUsers: adminCount,
      regularUsers: userCount - adminCount
    },
    executionTime: `${endTime - startTime}ms`,
    note: "Parallel I/O - all queries executed simultaneously",
    data: users
  });
});

// ============================================================================
// OPTIMIZATION 4: CACHING DEMO
// ============================================================================

// BEFORE: No caching (slow for repeated requests)
app.get("/api/users/no-cache", async (req, res) => {
  const startTime = Date.now();
  const { role } = req.query;
  const filter = role ? { role } : {};
  
  const users = await UserModel.find(filter).lean();
  
  const endTime = Date.now();
  res.json({
    executionTime: `${endTime - startTime}ms`,
    note: "No caching - database hit every time",
    data: users,
    count: users.length
  });
});

// AFTER: TTL Cache (fast for repeated requests)
app.get("/api/users/ttl-cache", async (req, res) => {
  const startTime = Date.now();
  const { role } = req.query;
  const filter = role ? { role } : {};
  const cacheKey = `users:${role || 'all'}`;
  
  let users;
  if (ttlCache.has(cacheKey)) {
    users = ttlCache.get(cacheKey);
  } else {
    users = await UserModel.find(filter).lean();
    ttlCache.set(cacheKey, users);
  }
  
  const endTime = Date.now();
  res.json({
    executionTime: `${endTime - startTime}ms`,
    note: "TTL Cache - cached for 60 seconds",
    data: users,
    count: users.length
  });
});

// AFTER: LRU Cache (fast for repeated requests)
app.get("/api/users/lru-cache", async (req, res) => {
  const startTime = Date.now();
  const { role } = req.query;
  const filter = role ? { role } : {};
  const cacheKey = `users:${role || 'all'}`;
  
  let users;
  if (lruCache.has(cacheKey)) {
    users = lruCache.get(cacheKey);
  } else {
    users = await UserModel.find(filter).lean();
    lruCache.set(cacheKey, users);
  }
  
  const endTime = Date.now();
  res.json({
    executionTime: `${endTime - startTime}ms`,
    note: "LRU Cache - cached with size limit",
    data: users,
    count: users.length
  });
});

// ============================================================================
// BENCHMARK ENDPOINT
// ============================================================================

app.get("/api/benchmark", async (req, res) => {
  const { optimization, iterations = 5 } = req.query;
  
  const endpoints = {
    indexing: {
      before: "/api/users/indexing-demo",
      after: "/api/users/indexing-demo"
    },
    projection: {
      before: "/api/users/full-projection",
      after: "/api/users/selective-projection"
    },
    parallel: {
      before: "/api/users/sequential",
      after: "/api/users/parallel"
    },
    cachingTtl: {
      before: "/api/users/no-cache",
      after: "/api/users/ttl-cache"
    },
    cachingLru: {
      before: "/api/users/no-cache",
      after: "/api/users/lru-cache"
    }
  };
  
  if (!optimization || !endpoints[optimization]) {
    return res.json({
      error: "Please specify optimization: indexing, projection, parallel, or caching",
      available: Object.keys(endpoints)
    });
  }
  
  const { before, after } = endpoints[optimization];
  const results = { optimization, iterations: parseInt(iterations) };
  
  // Benchmark before
  const beforeTimes = [];
  for (let i = 0; i < iterations; i++) {
    const start = Date.now();
    await fetch(`http://localhost:${process.env.PORT}${before}`);
    beforeTimes.push(Date.now() - start);
  }
  
  // Benchmark after
  const afterTimes = [];
  for (let i = 0; i < iterations; i++) {
    const start = Date.now();
    await fetch(`http://localhost:${process.env.PORT}${after}`);
    afterTimes.push(Date.now() - start);
  }
  
  results.before = {
    avg: Math.round(beforeTimes.reduce((a, b) => a + b, 0) / beforeTimes.length),
    min: Math.min(...beforeTimes),
    max: Math.max(...beforeTimes),
    times: beforeTimes
  };
  
  results.after = {
    avg: Math.round(afterTimes.reduce((a, b) => a + b, 0) / afterTimes.length),
    min: Math.min(...afterTimes),
    max: Math.max(...afterTimes),
    times: afterTimes
  };
  
  results.improvement = {
    speedup: (results.before.avg / results.after.avg).toFixed(2) + "x",
    timeSaved: results.before.avg - results.after.avg + "ms"
  };
  
  res.json(results);
});

// ============================================================================
// ORIGINAL ENDPOINT (for backward compatibility)
// ============================================================================

app.get("/api/users", async (req, res) => {
  const { role } = req.query;
  const filter = role ? { role } : {};
  const users = await UserModel.find(filter).lean();
  res.json(users);
});

app.listen(process.env.PORT, () => {
  console.log(`🚀 Server running on http://localhost:${process.env.PORT}`);
  console.log(`\n📊 Available optimization endpoints:`);
  console.log(`   Indexing:     GET /api/users/indexing-demo (shows before/after based on index status)`);
  console.log(`   Projection:   GET /api/users/full-projection vs /api/users/selective-projection`);
  console.log(`   Parallel I/O: GET /api/users/sequential vs /api/users/parallel`);
  console.log(`   Caching:      GET /api/users/no-cache vs /api/users/ttl-cache vs /api/users/lru-cache`);
  console.log(`   Benchmark:    GET /api/benchmark?optimization=indexing&iterations=5`);
});
