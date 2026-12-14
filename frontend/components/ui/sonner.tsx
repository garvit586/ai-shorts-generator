import { Toaster as Sonner } from "sonner"

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="dark"
      className="toaster group"
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-[#111113] group-[.toaster]:text-white group-[.toaster]:border group-[.toaster]:border-white/[0.08] group-[.toaster]:shadow-xl group-[.toaster]:rounded-xl",
          description: "group-[.toast]:text-zinc-400",
          actionButton:
            "group-[.toast]:bg-violet-600 group-[.toast]:text-white",
          cancelButton:
            "group-[.toast]:bg-white/[0.05] group-[.toast]:text-zinc-300",
          success: "group-[.toast]:border-emerald-500/20",
          error: "group-[.toast]:border-red-500/20",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
