/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // A page that works out its own title and picture (a shared devotional or
  // sermon) sends them in the head of the page for every reader. Left alone,
  // only the link readers Next knows by name get them there; for the rest they
  // arrive after the head, where an app unfurling a link does not look.
  htmlLimitedBots: /.*/,
  // The Gatherings, the Table and the calendar were taken out of the app, and
  // their addresses live on in invitations, old notifications and bookmarks.
  // Each lands on the home screen rather than on a page that is not there.
  // Not permanent: a browser holds on to a permanent redirect for good, and
  // that is not a decision to make for an address that may be used again.
  async redirects() {
    return [
      "/churches/:path*",
      "/menu/messages/:path*",
      "/calendar",
      "/join/:path*",
    ].map((source) => ({ source, destination: "/discover", permanent: false }));
  },
};

export default nextConfig;
