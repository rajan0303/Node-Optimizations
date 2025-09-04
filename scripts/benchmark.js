import fetch from 'node-fetch';

const BASE_URL = 'http://localhost:3000';

async function benchmarkEndpoint(endpoint, iterations = 5) {
  const times = [];
  
  for (let i = 0; i < iterations; i++) {
    const start = Date.now();
    try {
      const response = await fetch(`${BASE_URL}${endpoint}`);
      const data = await response.json();
      times.push(Date.now() - start);
    } catch (error) {
      console.error(`Error testing ${endpoint}:`, error.message);
      return null;
    }
  }
  
  return {
    avg: Math.round(times.reduce((a, b) => a + b, 0) / times.length),
    min: Math.min(...times),
    max: Math.max(...times),
    times
  };
}

async function runBenchmark() {
  console.log('🚀 Node.js Performance Optimization Benchmark\n');
  
  const optimizations = [
    {
      name: 'Indexing',
      before: '/api/users/indexing-demo?role=admin',
      after: '/api/users/indexing-demo?role=admin'
    },
    {
      name: 'Projection',
      before: '/api/users/full-projection?role=admin&limit=1000',
      after: '/api/users/selective-projection?role=admin&limit=1000'
    },
    {
      name: 'Parallel I/O',
      before: '/api/users/sequential?role=admin',
      after: '/api/users/parallel?role=admin'
    },
    {
      name: 'Caching-TTL',
      before: '/api/users/no-cache?role=admin',
      after: '/api/users/ttl-cache?role=admin'
    },
    {
      name: 'Caching-LRU',
      before: '/api/users/no-cache?role=admin',
      after: '/api/users/lru-cache?role=admin'
    }
  ];
  
  for (const opt of optimizations) {
    console.log(`📊 Testing ${opt.name} Optimization:`);
    console.log('─'.repeat(50));
    
    const before = await benchmarkEndpoint(opt.before);
    const after = await benchmarkEndpoint(opt.after);
    
    if (before && after) {
      const speedup = (before.avg / after.avg).toFixed(2);
      const timeSaved = before.avg - after.avg;
      
      console.log(`Before: ${before.avg}ms (${before.min}-${before.max}ms)`);
      console.log(`After:  ${after.avg}ms (${after.min}-${after.max}ms)`);
      console.log(`🚀 Speedup: ${speedup}x faster`);
      console.log(`⏱️  Time saved: ${timeSaved}ms\n`);
    } else {
      console.log('❌ Benchmark failed\n');
    }
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runBenchmark().catch(console.error);
}

export { benchmarkEndpoint, runBenchmark };
