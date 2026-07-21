export default function ComingSoon({ title }: { title: string }) {
  return (
    <div className="p-16 text-center max-w-xl mx-auto">
      <div className="w-16 h-16 rounded-2xl bg-brand/15 text-brand mx-auto flex items-center justify-center text-2xl font-extrabold">
        {title[0]}
      </div>
      <h1 className="text-xl font-extrabold text-ink mt-4">{title}</h1>
      <p className="text-dim mt-2 text-sm">Coming next as we port this feature<br />from the mobile app.</p>
    </div>
  );
}
