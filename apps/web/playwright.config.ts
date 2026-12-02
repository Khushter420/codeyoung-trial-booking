import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir:"./tests/e2e",
  use:{ baseURL:"http://127.0.0.1:5173", trace:"retain-on-failure" },
  projects:[
    { name:"desktop-chromium", use:{ ...devices["Desktop Chrome"] } },
    { name:"mobile-chromium", use:{ ...devices["Pixel 7"] } }
  ],
  webServer:[
    { command:"npm run dev -w apps/api", url:"http://127.0.0.1:3001/health", reuseExistingServer:true },
    { command:"npm run dev -w apps/web", url:"http://127.0.0.1:5173", reuseExistingServer:true }
  ]
});
