export default function StatementsLoading() {
  return (
    <div className="w-4/5 mx-auto">
      <div className="flex justify-between items-center mb-8">
        <div className="h-10 w-48 bg-gray-200 rounded animate-pulse"></div>
        <div className="h-12 w-32 bg-gray-200 rounded animate-pulse"></div>
      </div>
      <div className="grid gap-5">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="bg-white rounded-xl border-2 border-gray-200 p-6 animate-pulse"
          >
            <div className="h-6 w-64 bg-gray-200 rounded mb-4"></div>
            <div className="h-4 w-48 bg-gray-200 rounded mb-2"></div>
            <div className="h-4 w-32 bg-gray-200 rounded"></div>
          </div>
        ))}
      </div>
    </div>
  );
}

