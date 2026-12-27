import type { Metadata } from 'next'; import { Missing } from '@/ui/status'; export const metadata: Metadata = { title: 'Block not found' }; export default function NotFound() { return <Missing />; }
