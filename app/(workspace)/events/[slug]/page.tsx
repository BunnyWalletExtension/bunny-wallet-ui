import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EventDetail } from "../../../../components/event-detail";
import { events } from "../../../../lib/events";

export function generateStaticParams() {
  return events.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const event = events.find((item) => item.slug === slug);
  return event ? { title: `${event.title} | BunnyWallet`, description: event.summary } : {};
}

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = events.find((item) => item.slug === slug);
  if (!event) notFound();
  return <EventDetail key={slug} event={event} />;
}
