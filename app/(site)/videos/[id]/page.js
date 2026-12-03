import { notFound } from 'next/navigation';
import { VideoDetail } from '@/components/video/Video';
import { buildMetadata, fetchApiJson } from '@/lib/seo';

async function getVideo(id) {
  if (!/^\d+$/.test(id)) return null;
  return fetchApiJson(`/videos/${id}`, { revalidate: 60, requireSuccess: true });
}

export async function generateMetadata({ params }) {
  const { id } = await params;
  const video = await getVideo(id);
  if (!video) notFound();
  return buildMetadata({ title: video.title, description: video.description, images: video.thumbnail_url, path: `/videos/${id}` });
}

export default async function VideoPage({ params }) {
  const { id } = await params;
  const video = await getVideo(id);
  if (!video) notFound();
  return <VideoDetail record={video} />;
}
