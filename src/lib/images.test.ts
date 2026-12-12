import assert from "node:assert/strict";
import test from "node:test";
import { bestImageUrl, dropSharedPlaceholders, imagesFromHtml, videoFromText } from "./images";

test("bestImageUrl prefers the largest Localist, LiveWhale, and CampusLabs assets", () => {
  assert.equal(
    bestImageUrl("https://localist-images.azureedge.net/photos/30698148838776/huge/abc.jpg"),
    "https://localist-images.azureedge.net/photos/30698148838776/original/abc.jpg",
  );
  assert.equal(
    bestImageUrl(
      "https://events.college.harvard.edu/live/image/gid/34/width/150/height/150/crop/1/src_region/0,0,750,528/poster.jpg",
    ),
    "https://events.college.harvard.edu/live/image/gid/34/poster.jpg",
  );
  assert.equal(
    bestImageUrl(
      "https://events.college.harvard.edu/live/image/gid/34/width/150/height/150/crop/1/src_region/0,0,200,180/tiny.jpg",
    ),
    null,
  );
  assert.equal(
    bestImageUrl("https://se-images.campuslabs.com/clink/images/abc.png?preset=med-w"),
    "https://se-images.campuslabs.com/clink/images/abc.png",
  );
  assert.equal(bestImageUrl("https://cdn.example.edu/themes/logo.png"), null);
  assert.equal(bestImageUrl("https://st1.zoom.us/static/image/thumb_for_launch.png"), null);
  assert.equal(bestImageUrl("https://myfitrec.bu.edu/assets/errorIcon.svg"), null);
  assert.equal(bestImageUrl("https://www.smith.edu/sites/default/files/styles/content_header_image_tier_two_large/banner.jpg"), null);
});

test("imagesFromHtml keeps og:image and the widest srcset candidate", () => {
  const html = `
    <meta property="og:image" content="/media/hero.jpg" />
    <img src="/themes/logo.png" width="40" />
    <img src="/photos/talk.jpg" srcset="/photos/talk-400.jpg 400w, /photos/talk-1600.jpg 1600w" />
  `;
  assert.equal(imagesFromHtml(html, "https://events.example.edu/e/1"), "https://events.example.edu/media/hero.jpg");
  const noSocial = `<img src="/photos/talk.jpg" srcset="/photos/talk-400.jpg 400w, /photos/talk-1600.jpg 1600w" />`;
  assert.equal(imagesFromHtml(noSocial, "https://events.example.edu/e/1"), "https://events.example.edu/photos/talk-1600.jpg");
});

test("videoFromText finds a youtube or file url and ignores zoom", () => {
  assert.match(videoFromText("Watch at https://youtu.be/abcdefghij then discussion.") || "", /youtu\.be\/abcdefghij/);
  assert.equal(videoFromText("Join https://zoom.us/j/123456789"), null);
});

test("dropSharedPlaceholders removes a default photo reused across a feed", () => {
  const shared = "https://images.example.edu/default.jpg";
  const events = Array.from({ length: 10 }, (_, index) => ({
    imageUrl: index === 0 ? "https://images.example.edu/unique.jpg" : shared,
  }));
  const cleaned = dropSharedPlaceholders(events);
  assert.equal(cleaned.filter((event) => event.imageUrl === shared).length, 0);
  assert.equal(cleaned[0].imageUrl, "https://images.example.edu/unique.jpg");
});
