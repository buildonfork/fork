import { notFound } from 'next/navigation'; import Lab from './lab';
/** test bench for the 3D scenes. It only exists while developing */
export default function Page() { if (process.env.NODE_ENV === 'production') notFound(); return <Lab />; }
