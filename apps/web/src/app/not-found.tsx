import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#BAE6FD] dark:bg-[#0B1120] comic-halftone-sky dark:bg-none flex items-center justify-center p-6">
      <div className="comic-card-yellow bg-[#FEF08A] p-8 max-w-md w-full text-center text-slate-950 space-y-4">
        <span className="inline-block px-3 py-1 rounded-xl bg-rose-500 text-white border-2 border-black font-comic text-sm">
          OUT OF BOUNDS!
        </span>
        <h1 className="font-comic text-4xl uppercase">404 — PAGE NOT FOUND</h1>
        <p className="font-bebas text-sm text-slate-700">
          THE REQUESTED AUCTION ROUTE DOES NOT EXIST OR HAS MOVED.
        </p>
        <Link
          href="/"
          className="comic-button inline-block px-5 py-2.5 rounded-xl bg-[#0284c7] text-white font-comic text-sm"
        >
          BACK TO AUCTION HQ
        </Link>
      </div>
    </div>
  );
}
