/**
 * Playwright's `test` with the browser kept off api.github.com. The pages ask GitHub
 * for the star count on idle, and an unauthenticated runner is rate limited (a 403 is
 * a console error that fails the specs collecting them). The stub answers like the API
 * with a count under the button's threshold, so it stays the uncounted "Star" button.
 */
import { test as base } from "@playwright/test";

export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route("https://api.github.com/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ stargazers_count: 0 }),
      }),
    );
    await use(context);
  },
});
