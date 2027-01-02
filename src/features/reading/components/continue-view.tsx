import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Empty } from "@/features/life/components/fields";
import { formatDay } from "@/features/life/dates";
import { istDateOf } from "@/features/quick-pay/datetime";
import { chapterTitle, minutesLeft, percentRead, type ShelfBook } from "../model";
import { Bar, Cover } from "./bits";

const time = (m: number) => (m < 1 ? "under a minute" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim());

/** The books begun and not finished, the last read first. */
export function ContinueView({ books, wpm }: { books: ShelfBook[]; wpm: number }) {
  if (!books.length)
    return (
      <div className="space-y-3 text-center">
        <Empty>No book is being read. Open one from your library and it will wait for you here.</Empty>
        <Button render={<Link href="/reading" />} nativeButton={false}>
          Open My Library
        </Button>
      </div>
    );
  return (
    <ul className="grid gap-4 lg:grid-cols-2">
      {books.map((b, i) => {
        const percent = percentRead(b);
        const { state, data } = b;
        return (
          <li key={b.id} className={i === 0 ? "lg:col-span-2" : undefined}>
            <Link href={`/reading/book/${b.id}`} className="flex gap-4 rounded-2xl border bg-card p-4 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50">
              <Cover book={b} className={i === 0 ? "w-28 shrink-0 sm:w-36" : "w-20 shrink-0"} />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <h2 className="line-clamp-2 font-semibold sm:text-lg">{data.title}</h2>
                <p className="truncate text-sm text-muted-foreground">{data.author}</p>
                <p className="truncate text-sm">{chapterTitle(data, state!.page)}</p>
                <div className="mt-auto space-y-1.5 pt-2">
                  <Bar percent={percent} />
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Page {state!.page + 1} of {data.pages} · {percent}% read · about {time(minutesLeft(b, wpm))} left · last read {formatDay(istDateOf(new Date(state!.lastAt)), false)}
                  </p>
                </div>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
