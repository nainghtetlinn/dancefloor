import assert from "node:assert/strict";
import test from "node:test";
import {
  buildBrowseTracksUrl,
  clampBrowseTracksPage,
  formatCreatorName,
  getPaginationItems,
  normalizeBrowseTracksQuery,
  parseBrowseTracksSearchParams,
  serializeBrowseTracksSearchParams,
  updateBrowseTracksQuery,
} from "./track-list";

test("normalizeBrowseTracksQuery applies safe defaults and trims search query", () => {
  assert.deepEqual(normalizeBrowseTracksQuery(), { page: 1, q: "" });
  assert.deepEqual(normalizeBrowseTracksQuery({ page: 0, q: "  neon  " }), {
    page: 1,
    q: "neon",
  });
  assert.deepEqual(normalizeBrowseTracksQuery({ page: 3, q: "pulse" }), {
    page: 3,
    q: "pulse",
  });
});

test("parseBrowseTracksSearchParams normalizes missing and invalid page/q values", () => {
  assert.deepEqual(parseBrowseTracksSearchParams(new URLSearchParams()), {
    page: 1,
    q: "",
  });
  assert.deepEqual(
    parseBrowseTracksSearchParams("page=3&q=%20%20neon%20pulse%20%20"),
    {
      page: 3,
      q: "neon pulse",
    },
  );
  assert.deepEqual(
    parseBrowseTracksSearchParams(new URLSearchParams({ page: "0", q: "   " })),
    { page: 1, q: "" },
  );
  for (const invalidPage of ["-1", "abc", "1.5", "", "99999999999999999999"]) {
    assert.deepEqual(
      parseBrowseTracksSearchParams(
        new URLSearchParams({ page: invalidPage, q: "disco" }),
      ),
      { page: 1, q: "disco" },
    );
  }
});

test("serializeBrowseTracksSearchParams and buildBrowseTracksUrl omit defaults", () => {
  assert.equal(serializeBrowseTracksSearchParams().toString(), "");
  assert.equal(
    serializeBrowseTracksSearchParams({ page: 1, q: "   " }).toString(),
    "",
  );
  assert.equal(
    serializeBrowseTracksSearchParams({ page: 0, q: "" }).toString(),
    "",
  );
  assert.equal(
    serializeBrowseTracksSearchParams({ page: 2, q: "" }).toString(),
    "page=2",
  );
  assert.equal(
    serializeBrowseTracksSearchParams({ page: 1, q: "  neon  " }).toString(),
    "q=neon",
  );
  assert.equal(
    serializeBrowseTracksSearchParams({
      page: 3,
      q: "  laser fox  ",
    }).toString(),
    "page=3&q=laser+fox",
  );

  assert.equal(buildBrowseTracksUrl("/tracks"), "/tracks");
  assert.equal(buildBrowseTracksUrl("/tracks", { page: 1, q: "" }), "/tracks");
  assert.equal(
    buildBrowseTracksUrl("/tracks", { page: 2, q: "  laser fox  " }),
    "/tracks?page=2&q=laser+fox",
  );
});

test("updateBrowseTracksQuery resets page to 1 when search changes and preserves q on page change", () => {
  const pageThree = { page: 3, q: "neon" };

  assert.deepEqual(updateBrowseTracksQuery(pageThree, { page: 5 }), {
    page: 5,
    q: "neon",
  });
  assert.deepEqual(updateBrowseTracksQuery(pageThree, { q: "  pulse  " }), {
    page: 1,
    q: "pulse",
  });
  assert.deepEqual(updateBrowseTracksQuery(pageThree, { q: "  neon  " }), {
    page: 3,
    q: "neon",
  });
  assert.deepEqual(updateBrowseTracksQuery(pageThree, { q: "" }), {
    page: 1,
    q: "",
  });
  assert.deepEqual(updateBrowseTracksQuery(pageThree, { page: 0 }), {
    page: 1,
    q: "neon",
  });
});

test("clampBrowseTracksPage clamps out-of-range pages to totalPages when totalPages >= 1", () => {
  assert.equal(clampBrowseTracksPage(5, 3), 3);
  assert.equal(clampBrowseTracksPage(2, 1), 1);
  assert.equal(clampBrowseTracksPage(3, 3), 3);
  assert.equal(clampBrowseTracksPage(1, 3), 1);
  assert.equal(clampBrowseTracksPage(3, 0), 3);
  assert.equal(clampBrowseTracksPage(0, 3), 1);
  assert.equal(clampBrowseTracksPage(-2, 0), 1);
});

test("getPaginationItems handles small counts and inserts ellipses without hiding a single page", () => {
  assert.deepEqual(getPaginationItems(1, 0), []);
  assert.deepEqual(getPaginationItems(1, 1), [1]);
  assert.deepEqual(getPaginationItems(4, 7), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(getPaginationItems(1, 10), [1, 2, "ellipsis", 10]);
  assert.deepEqual(getPaginationItems(4, 10), [1, 2, 3, 4, 5, "ellipsis", 10]);
  assert.deepEqual(getPaginationItems(5, 10), [
    1,
    "ellipsis",
    4,
    5,
    6,
    "ellipsis",
    10,
  ]);
  assert.deepEqual(getPaginationItems(10, 10), [1, "ellipsis", 9, 10]);
  assert.deepEqual(getPaginationItems(99, 10), [1, "ellipsis", 9, 10]);
});

test("formatCreatorName returns trimmed display name or Unknown Creator fallback", () => {
  assert.equal(formatCreatorName("  Ada Lovelace  "), "Ada Lovelace");
  assert.equal(formatCreatorName(null), "Unknown Creator");
  assert.equal(formatCreatorName(undefined), "Unknown Creator");
  assert.equal(formatCreatorName(""), "Unknown Creator");
  assert.equal(formatCreatorName("   \t\n  "), "Unknown Creator");
});
