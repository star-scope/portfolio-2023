module.exports = {
    reactStrictMode: true,
    // assetPrefix: process.env.DEPLOY_GH_PAGES ? '/portfolio-2023/' : '',
    images: {
      domains: ['lh3.googleusercontent.com', 'drive.google.com', 'res.cloudinary.com'],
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
