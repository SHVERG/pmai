import { Link } from "react-router-dom";

import { Button } from "../components/ui";

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <p className="text-6xl font-semibold tracking-tight text-muted-foreground">404</p>
      <div className="space-y-1">
        <p className="text-lg font-medium">Страница не найдена</p>
        <p className="text-sm text-muted-foreground">
          Возможно, ссылка устарела или страница была удалена.
        </p>
      </div>
      <Link to="/">
        <Button>На главную</Button>
      </Link>
    </div>
  );
}
