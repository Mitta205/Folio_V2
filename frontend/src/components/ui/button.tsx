import { useContext, type ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { clsx } from 'clsx'
import { Slot, Tooltip } from 'radix-ui'
import { twMerge } from 'tailwind-merge'
import { PortalTarget } from './portalTarget'

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-action disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'border-line bg-panel text-foreground hover:bg-subtle',
        ghost: 'border-transparent text-foreground hover:bg-subtle aria-pressed:bg-tint aria-pressed:text-selection',
        primary: 'border-action bg-action text-on-action hover:bg-action-hover',
      },
      size: {
        default: 'h-8 px-2.5',
        compact: 'h-7 px-2',
        icon: 'size-8 p-0',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

type Props = ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }

export function Button({ className, variant, size, asChild, type = 'button', ...props }: Props) {
  const Component = asChild ? Slot.Root : 'button'
  return <Component type={type} className={twMerge(clsx(buttonVariants({ variant, size }), className))} {...props} />
}

export function IconButton({ label, variant = 'ghost', ...props }: Props & { label: string }) {
  const portal = useContext(PortalTarget)
  return <Tooltip.Root>
    <Tooltip.Trigger asChild><Button size="icon" variant={variant} aria-label={label} {...props} /></Tooltip.Trigger>
    <Tooltip.Portal container={portal}><Tooltip.Content className="folio-tooltip" sideOffset={5}>{label}</Tooltip.Content></Tooltip.Portal>
  </Tooltip.Root>
}
