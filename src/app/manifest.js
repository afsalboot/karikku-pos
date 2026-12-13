export default function manifest() {
  return {
    name: "Karikku POS",
    short_name: "Karikku POS",
    description: "Karikku Juice Shop point of sale",
    start_url: "/",
    display: "standalone",
    background_color: "#f3f5f0",
    theme_color: "#1d5c3f",
    icons: [
      { src: "/logo.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png", purpose: "any" },
    ],
  };
}
