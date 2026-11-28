import React, { useEffect } from 'react';
import { AppProps } from 'next/app';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Footer from '../src/components/nav/footer';
import '../src/styles/styles.css';

const MyApp: React.FC<AppProps> = ({ Component, pageProps }) => {
  const router = useRouter();

  useEffect(() => {
    const body = document.body;
    // startsWith, because a game's own page is /library/[id] and wants the
    // same treatment as the library it belongs to.
    const scrollablePages = ['/marquez', '/photography', '/library'];
    if (scrollablePages.some((p) => router.pathname === p || router.pathname.startsWith(`${p}/`))) {
      body.classList.add('scrollable-page');
    } else {
      body.classList.remove('scrollable-page');
    }
  }, [router.pathname]);

  return (
    <div>
      <Head>
        <link rel="icon" href="/icons/icon-512x512.png" />
      </Head>
      <main>
        <Component {...pageProps} />
      </main>
      {!['/marquez', '/library'].some(
        (p) => router.pathname === p || router.pathname.startsWith(`${p}/`)
      ) && <Footer />}
    </div>
  );
};

export default MyApp;
