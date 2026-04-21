import { ArrowRight, Zap } from "lucide-react";
import { Button } from "@/components/ui";

export const Hero = () => {
  return (
    <section className="relative mx-auto max-w-7xl px-4 py-32 sm:px-6 lg:px-8">
      <div className="text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1 text-sm text-muted-foreground">
          <Zap className="size-3.5 fill-current" />
          <span>Powered by Next.js 15</span>
        </div>
        <h1 className="mt-8 text-5xl font-bold tracking-tight text-foreground sm:text-6xl lg:text-7xl">
          Build faster with a
          <br />
          <span className="text-primary">professional</span> codebase
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground sm:text-xl">
          A production-ready Next.js 15 starter with TypeScript, Tailwind CSS,
          shadcn/ui components, and feature-based architecture. Ship faster, scale
          confidently.
        </p>
        <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Button size="lg" asChild>
            <a href="/docs">
              Get Started
              <ArrowRight className="size-4" />
            </a>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <a href="/docs/getting-started">
              Read the Docs
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
};
