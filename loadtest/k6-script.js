// =============================================================
// Load test for QualiBytesShop (README step 12)
//
// Simulates shoppers who open the home page and the product list.
// It runs inside the cluster against the DEV service, so it does not
// depend on DNS or the load balancer and never touches prod.
//
// Stages: 1 minute ramp-up to 30 virtual users, 4 minutes steady,
// 1 minute ramp-down. Watch the HPA add pods while it runs:
//   kubectl -n qbshop-dev get hpa qbshop-hpa -w
// =============================================================
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://qbshop-service.qbshop-dev.svc.cluster.local';

export const options = {
  stages: [
    { duration: '1m', target: 30 },
    { duration: '4m', target: 30 },
    { duration: '1m', target: 0 },
  ],
  // The test fails if these targets are missed
  thresholds: {
    http_req_failed: ['rate<0.01'],     // fewer than 1% errors
    http_req_duration: ['p(95)<1000'],  // 95% of requests under 1 second
  },
};

export default function () {
  const home = http.get(`${BASE_URL}/`);
  check(home, { 'home page 200': (r) => r.status === 200 });

  const products = http.get(`${BASE_URL}/api/products`);
  check(products, { 'products API 200': (r) => r.status === 200 });

  // A real shopper pauses between pages
  sleep(1);
}
