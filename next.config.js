module.exports = {
    reactStrictMode: true,
    // assetPrefix: process.env.DEPLOY_GH_PAGES ? '/portfolio-2023/' : '',
    images: {
      // The same three hosts as before. Newer Next dropped the old `domains`
      // list in favour of patterns, which also pin these to https.
      remotePatterns: [
        { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
        { protocol: 'https', hostname: 'drive.google.com' },
        { protocol: 'https', hostname: 'res.cloudinary.com' },
      ],
    },
    // `next dev` and `next build` both own .next, and running one while the
    // other is up corrupts it: the dev server starts serving "missing required
    // error components, refreshing" and nothing short of deleting the folder
    // brings it back.
    //
    // A check-only build can therefore be sent somewhere else:
    //
    //   BUILD_DIR=.next-verify npm run build
    //
    // Vercel sets neither, so deployments build into .next as they always did.
    distDir: process.env.BUILD_DIR || '.next',
  }
