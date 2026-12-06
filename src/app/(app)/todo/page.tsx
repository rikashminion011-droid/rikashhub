import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { plusDays, weekStart } from "@/features/life/dates";
import { planTaskAction } from "@/features/planner/actions";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { deleteTaskAction, listTasksAction, moveTasksAction, reorderTasksAction, saveTaskAction, taskDoneAction } from "@/features/todo/actions";
import { TodoView } from "@/features/todo/components/todo-view";
import { listTasks } from "@/features/todo/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "To-Do List" };

export default async function TodoPage() {
  const user = await requireUser();
  const today = istDateOf(new Date());
  let props: React.ComponentProps<typeof TodoView>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const settings = (await getSettings(db, user.id)).todo;
    const range = settings.defaultView === "day" ? { from: today, to: today } : settings.defaultView === "week" ? { from: weekStart(today), to: plusDays(weekStart(today), 6) } : { from: today, to: plusDays(today, 366) };
    const tasks = await listTasks(db, user.id, range.from, range.to);
    props = { today: today, settings: settings, initial: tasks, initialRange: range, actions: { list: listTasksAction, save: saveTaskAction, done: taskDoneAction, remove: deleteTaskAction, move: moveTasksAction, reorder: reorderTasksAction, plan: planTaskAction } };
  } catch (error) {
    console.error("[todo] could not load", error);
    return (
      <>
        <PageHeader title="To-Do List" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <TodoView {...props} />;
}
