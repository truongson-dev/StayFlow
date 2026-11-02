import dynamic from 'next/dynamic';
import Head from 'next/head';
const Landing = dynamic(() => import('../landing').then((module) => module.App), {
  ssr: false,
  loading: () => null,
});
export default function LandingPage({ captchaSiteKey }: { captchaSiteKey: string }) {
  return (
    <>
      <Head>
        <title>StayFlow — Nền tảng vận hành cho cơ sở lưu trú</title>
        <meta
          name="description"
          content="StayFlow — Nền tảng vận hành lưu trú: đăng ký lưu trú và QR cho khách, điều phối yêu cầu theo SLA, ứng dụng nhân viên Android và iPhone, đồng bộ được với các PMS khách sạn đang dùng."
        />
      </Head>
      <Landing captchaSiteKey={captchaSiteKey} />
    </>
  );
}

export { getServerSideProps } from '../landing/server';
