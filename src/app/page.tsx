import HomeClient from "@/components/HomeClient";
import { getPublicSlides } from "@/app/actions/portada";

export const revalidate = 300;

export default async function Home() {
  const slides = await getPublicSlides().catch(() => []);
  return <HomeClient initialSlides={slides} />;
}
