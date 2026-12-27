import {
  Button,
  Checkbox,
  FormControl,
  FormControlLabel,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Popper,
  PopperProps,
  Select,
  TextField,
  Typography,
} from '@mui/material';
import styled from '@emotion/styled';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { TbExternalLink, TbLinkPlus } from 'react-icons/tb';
import { useHeadings } from './use-headings';
import {
  LinkVariantOption,
  LinkVariantOptions,
} from './extensions/link-variant';
import * as z from 'zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  EditorStateSnapshot,
  posToDOMRect,
  useCurrentEditor,
  useEditorState,
} from '@tiptap/react';
import { equals } from 'ramda';

const ElevatedPopper = styled(Popper)`
  z-index: 100;
`;

const Form = styled(Paper)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing(2)};
  width: 340px;
  padding: ${({ theme }) => theme.spacing(3)};
` as typeof Paper;

const Title = styled.div`
  font-weight: 700;
`;

const RemoveLinkButton = styled(Button)`
  align-self: flex-start;
`;

const Actions = styled('div')`
  display: flex;
  gap: ${({ theme }) => theme.spacing(1)};
`;

const CancelButton = styled(Button)`
  background-color: ${({ theme }) => theme.vars.palette.grey[100]};
  color: ${({ theme }) => theme.vars.palette.text.primary};

  &:hover {
    background-color: ${({ theme }) => theme.vars.palette.grey[200]};
  }

  [data-mui-color-scheme='dark'] & {
    background-color: ${({ theme }) => theme.vars.palette.grey[800]};

    &:hover {
      background-color: ${({ theme }) => theme.vars.palette.grey[700]};
    }
  }
`;

const mailTo = 'mailto:';
const openableProtocols = ['http:', 'https:', mailTo];

function getLinkType(
  href: string | undefined,
  headings: ReturnType<typeof useHeadings>
) {
  if (href?.startsWith(mailTo)) {
    return 'email';
  }

  if (
    href?.startsWith('#') &&
    // Manually anchor links are possible
    headings.find(({ id }) => id === href.substring(1))
  ) {
    return 'anchor';
  }

  return 'web';
}

function stripMailto(href: string | undefined) {
  return href?.startsWith(mailTo) ? href.slice(mailTo.length) : href;
}

type LinkPopoverProps = {
  id?: string;
  open: boolean;
  anchorEl: PopperProps['anchorEl'];
  onClose: () => void;
  onDismiss?: () => void;
};

const createLinkSchema = (t: TFunction) => {
  const invalidUrl = t('errorMessages.invalidUrlErrorMessage');

  return z.union([
    z.object({
      type: z.literal('web'),
      url: z
        .string()
        .url(invalidUrl)
        .or(z.string().startsWith('#', invalidUrl))
        .or(z.string().startsWith('/', invalidUrl)),
      newTab: z.boolean(),
      variant: z.string().nullish(),
    }),
    z.object({
      type: z.literal('email'),
      url: z.string().email(t('errorMessages.invalidEmailErrorMessage')),
      newTab: z.boolean(),
      variant: z.string().nullish(),
    }),
    z.object({
      type: z.literal('anchor'),
      url: z.string(),
      newTab: z.boolean(),
      variant: z.string().nullish(),
    }),
  ]);
};

type LinkFormValues = z.infer<ReturnType<typeof createLinkSchema>>;

const selectLinkState = ({ editor }: EditorStateSnapshot) => {
  if (!editor || editor.isDestroyed) {
    return {
      isLink: false,
      href: undefined as string | undefined,
      target: undefined as string | undefined,
      variant: undefined as string | undefined,
    };
  }

  return {
    isLink: editor.isActive('link') ?? false,
    href: editor.getAttributes('link').href,
    target: editor.getAttributes('link').target,
    variant: editor.getAttributes('link').variant,
  };
};

export function LinkPopover({
  id,
  open,
  anchorEl,
  onClose,
  onDismiss = onClose,
}: LinkPopoverProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const headings = useHeadings();

  const editor = useCurrentEditor().editor!;
  const variants =
    (
      editor.extensionManager.extensions.find(
        extension => extension.name === 'linkVariant'
      )?.options as LinkVariantOptions | undefined
    )?.variants ?? [];

  const editorState = useEditorState({
    editor,
    selector: selectLinkState,
    equalityFn: equals,
  });

  const applyLink = useCallback(
    (url: string, attrs?: { target?: string; variant?: string | null }) => {
      if (!url) {
        return;
      }

      const { empty } = editor.state.selection;
      const target = attrs?.target ?? editor.getAttributes('link').target;
      const variant = attrs?.variant ?? null;
      const chain = editor.chain().focus().extendMarkRange('link');

      if (empty && !editor.isActive('link')) {
        chain
          .insertContent({
            type: 'text',
            text: url,
            marks: [{ type: 'link', attrs: { href: url, target, variant } }],
          })
          .run();
      } else {
        chain
          .setLink({ href: url, target })
          .updateAttributes('link', { variant })
          .run();
      }
    },
    [editor]
  );

  const removeLink = useCallback(() => {
    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .unsetLink()
      .setMeta('preventAutolink', true)
      .run();
  }, [editor]);

  const linkSchema = useMemo(() => createLinkSchema(t), [t]);

  const { control, handleSubmit, watch, formState, reset, trigger } =
    useForm<LinkFormValues>({
      resolver: zodResolver(linkSchema),
      mode: 'onTouched',
      reValidateMode: 'onChange',
    });

  const onSubmit = handleSubmit(({ type, url, newTab, variant }) => {
    applyLink(type === 'email' ? `${mailTo}${url}` : url, {
      target: newTab ? '_blank' : '',
      variant: variant || null,
    });
    onClose();
  }, console.warn);

  const linkType = useWatch({ control, name: 'type' });

  useEffect(() => {
    reset({
      type: getLinkType(editorState.href, headings),
      url: stripMailto(editorState.href),
      newTab: editorState.isLink ? editorState.target === '_blank' : true,
      variant: editorState.variant ?? null,
    } as LinkFormValues);
  }, [headings, editorState, reset]);

  return (
    <ElevatedPopper
      id={id}
      role="dialog"
      aria-labelledby={titleId}
      open={open}
      anchorEl={anchorEl}
      placement="bottom-start"
      disablePortal
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onDismiss();
        }

        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          onSubmit();
        }
      }}
    >
      <Form>
        <Typography
          id={titleId}
          variant="subtitle1"
          component={Title}
        >
          {t('richtext.link.title')}
        </Typography>

        <Controller
          control={control}
          name="type"
          render={({ field }) => (
            <FormControl fullWidth>
              <InputLabel>{t('richtext.link.type')}</InputLabel>
              <Select
                {...field}
                label={t('richtext.link.type')}
                onChange={event => {
                  field.onChange(event);
                  trigger('url');
                }}
              >
                <MenuItem value="web">{t('richtext.link.web')}</MenuItem>
                <MenuItem value="email">{t('richtext.link.email')}</MenuItem>

                {!!headings.length && (
                  <MenuItem value="anchor">
                    {t('richtext.link.anchor')}
                  </MenuItem>
                )}
              </Select>
            </FormControl>
          )}
        />

        {linkType === 'anchor' ?
          <Controller
            control={control}
            name="url"
            render={({ field }) => (
              <FormControl fullWidth>
                <InputLabel>{t('richtext.link.anchor')}</InputLabel>

                <Select
                  {...field}
                  displayEmpty
                  label={t('richtext.link.anchor')}
                >
                  <MenuItem
                    value=""
                    disabled
                  >
                    {t('richtext.link.selectAnchor')}
                  </MenuItem>

                  {headings.map(heading => (
                    <MenuItem
                      key={heading.id}
                      value={`#${heading.id}`}
                    >
                      {heading.text || heading.id}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
          />
        : <Controller
            control={control}
            name="url"
            render={({ field, fieldState: { error } }) => (
              <TextField
                {...field}
                autoFocus
                fullWidth
                label={
                  linkType === 'email' ?
                    t('richtext.link.email')
                  : t('richtext.link.url')
                }
                type={linkType === 'email' ? 'email' : 'url'}
                error={!!error}
                helperText={error?.message}
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          edge="end"
                          size="small"
                          title={t('richtext.link.openLink')}
                          disabled={!field.value}
                          onClick={() => {
                            const url =
                              linkType === 'email' ?
                                `${mailTo}${field.value}`
                              : field.value;
                            const protocol = URL.parse(
                              url ?? '',
                              window.location.href
                            )?.protocol;

                            if (
                              !field.value ||
                              !protocol ||
                              !openableProtocols.includes(protocol)
                            ) {
                              return;
                            }

                            window.open(url, '_blank', 'noopener,noreferrer');
                          }}
                        >
                          <TbExternalLink size={18} />
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />
            )}
          />
        }

        <Controller
          control={control}
          name="newTab"
          render={({ field }) => (
            <FormControlLabel
              control={
                <Checkbox
                  {...field}
                  checked={field.value}
                />
              }
              label={t('richtext.link.openInNewTab')}
            />
          )}
        />

        {variants.length > 0 && (
          <Controller
            control={control}
            name="variant"
            render={({ field }) => (
              <FormControl fullWidth>
                <InputLabel shrink>{t('richtext.link.style')}</InputLabel>
                <Select
                  {...field}
                  displayEmpty
                  value={field.value ?? ''}
                  label={t('richtext.link.style')}
                  onChange={event => field.onChange(event.target.value || null)}
                >
                  <MenuItem value="">
                    {t('richtext.link.defaultStyle')}
                  </MenuItem>
                  {variants.map((option: LinkVariantOption) => (
                    <MenuItem
                      key={option.value}
                      value={option.value}
                    >
                      {t(option.labelKey)}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
          />
        )}

        {editorState.isLink && (
          <RemoveLinkButton
            variant="text"
            size="small"
            color="error"
            onClick={() => {
              removeLink();
              onClose();
            }}
          >
            {t('richtext.link.remove')}
          </RemoveLinkButton>
        )}

        <Actions>
          <CancelButton
            fullWidth
            variant="contained"
            disableElevation
            onClick={onDismiss}
            type="button"
          >
            {t('cancel')}
          </CancelButton>

          <Button
            fullWidth
            variant="contained"
            disableElevation
            disabled={!formState.isValid}
            onClick={onSubmit}
          >
            {t('save')}
          </Button>
        </Actions>
      </Form>
    </ElevatedPopper>
  );
}

export function LinkPopoverButton({ isLink }: { isLink: boolean }) {
  const { t } = useTranslation();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const popoverId = useId();

  return (
    <>
      <IconButton
        size="small"
        ref={anchorRef}
        aria-label={
          isLink ? t('richtext.menuBar.editLink') : t('richtext.menuBar.link')
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        color={isLink ? 'primary' : undefined}
        onClick={() => setOpen(true)}
      >
        <TbLinkPlus size={18} />
      </IconButton>

      <LinkPopover
        id={popoverId}
        open={open}
        anchorEl={() => anchorRef.current!}
        onClose={() => setOpen(false)}
        onDismiss={() => {
          setOpen(false);
          anchorRef.current?.focus();
        }}
      />
    </>
  );
}

export function CaretLinkPopover() {
  const editor = useCurrentEditor().editor!;
  const [anchorEl, setAnchorEl] = useState<PopperProps['anchorEl']>(null);

  useEffect(() => {
    const openLinkMenu = () => {
      const { empty, from, to } = editor.state.selection;

      if (!empty) {
        return;
      }

      const rect = posToDOMRect(editor.view, from, to);
      setAnchorEl({ getBoundingClientRect: () => rect });
    };

    editor.on('openLinkMenu', openLinkMenu);

    return () => {
      editor.off('openLinkMenu', openLinkMenu);
    };
  }, [editor]);

  return (
    <LinkPopover
      open={!!anchorEl}
      anchorEl={anchorEl}
      onClose={() => {
        setAnchorEl(null);
        editor.commands.focus();
      }}
    />
  );
}
