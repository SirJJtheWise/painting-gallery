// Your paintings, in the order they appear (the first one sits on top of the pile).
// file: the full-size image, thumb: a smaller copy for the pile and lists,
// w / h: the painting's proportions (pixel size is fine), title: shown on the site.
// Easiest: on GitHub open Issues → New issue → "New painting", fill in the title and attach a photo.
// It is cropped, added below and published automatically (see .github/workflows/add-painting.yml).
// By hand: python tools/prepare_painting.py PHOTO SLUG, then add a line below.
// Optional, shown on the painting's page when you add them:
//   description: "A short line about it", medium: "Acrylic on canvas", size: "24 × 30 cm", year: "2026"
const PAINTINGS = [
  { file: "images/paintings/sunset-flowers.jpg", thumb: "images/paintings/sunset-flowers-sm.jpg", w: 935, h: 1142, title: "Sunset Flowers" },
  { file: "images/paintings/living-room.jpg", thumb: "images/paintings/living-room-sm.jpg", w: 1125, h: 928, title: "The Living Room" },
  { file: "images/paintings/purple-towers.jpg", thumb: "images/paintings/purple-towers-sm.jpg", w: 963, h: 1162, title: "Purple Towers" },
  { file: "images/paintings/grapes.jpg", thumb: "images/paintings/grapes-sm.jpg", w: 941, h: 1139, title: "Grapes" },
  { file: "images/paintings/pink-dancer.jpg", thumb: "images/paintings/pink-dancer-sm.jpg", w: 988, h: 1268, title: "Pink Dancer" },
  { file: "images/paintings/two-frogs.jpg", thumb: "images/paintings/two-frogs-sm.jpg", w: 1215, h: 1218, title: "Two Frogs" },
  { file: "images/paintings/skeleton-flower.jpg", thumb: "images/paintings/skeleton-flower-sm.jpg", w: 1375, h: 1384, title: "Skeleton with Flower" },
];
