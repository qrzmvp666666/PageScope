import {
  Button,
  Column,
  Form,
  FormButtons,
  FormField,
  FormFieldArray,
  FormSubmitButton,
  Grid,
  Icon,
  ListSeparator,
  Loading,
  Row,
  Text,
  TextField,
} from '@talivia/react-zen';
import { Fragment, useState } from 'react';
import { useApi, useMessages, useMobile, useUpdateQuery } from '@/components/hooks';
import { useReportQuery } from '@/components/hooks/queries/useReportQuery';
import { Plus, X } from '@/components/icons';
import { ActionSelect } from '@/components/input/ActionSelect';
import { LookupField } from '@/components/input/LookupField';
import { FUNNEL_STEPS_MAX } from '@/lib/constants';
import { EventDataFilterRow, useEventDataDateRange } from './EventDataFilterRow';

function StepRow({
  index,
  websiteId,
  initialEventName,
  onRemove,
  onPasteEvents,
}: {
  index: number;
  websiteId: string;
  initialEventName?: string;
  onRemove: () => void;
  onPasteEvents: (lines: string[]) => boolean;
}) {
  const { t, labels } = useMessages();
  const { isMobile } = useMobile();
  const { get, useQuery } = useApi();
  const [eventName, setEventName] = useState(initialEventName ?? '');
  const { startAt, endAt } = useEventDataDateRange();

  const { data: eventProperties } = useQuery<Array<{ propertyName: string }>>({
    queryKey: ['event-data:properties', { websiteId, eventName, searchValue: '', startAt, endAt }],
    queryFn: () =>
      get(`/websites/${websiteId}/event-data/properties`, {
        startAt,
        endAt,
        ...(eventName ? { event: eventName } : {}),
      }),
    enabled: !!websiteId && !!eventName,
  });

  const hasEventData = (eventProperties?.length ?? 0) > 0;

  const valueField = (
    <FormField name={`steps.${index}.value`} rules={{ required: t(labels.required) }}>
      {({ field, context }) => {
        const type = context.watch(`steps.${index}.type`);
        return (
          <div
            onPasteCapture={event => {
              if (!(event.target instanceof HTMLInputElement)) return;
              const text = event.clipboardData.getData('text/plain');
              if (!/[\r\n]/.test(text)) return;
              const lines = text
                .split(/\r\n|\r|\n/)
                .map(line => line.trim())
                .filter(Boolean);
              if (!lines.length) return;
              event.preventDefault();
              if (onPasteEvents(lines)) setEventName(lines[0]);
            }}
          >
            <LookupField
              websiteId={websiteId}
              type={type}
              {...field}
              onValueChange={(v: string) => {
                setEventName(v);
              }}
            />
          </div>
        );
      }}
    </FormField>
  );

  return (
    <Column gap>
      <Text color="muted">
        {index === 0 ? 'Entrance · first observed step' : `Step ${index + 1}`}
      </Text>
      {isMobile ? (
        <Grid columns="1fr auto" gap alignItems="start">
          <Column gap>
            <FormField name={`steps.${index}.type`} rules={{ required: t(labels.required) }}>
              <ActionSelect />
            </FormField>
            {valueField}
          </Column>
          <Button onPress={onRemove}>
            <Icon size="sm">
              <X />
            </Icon>
          </Button>
        </Grid>
      ) : (
        <Grid columns="260px 1fr auto" gap>
          <Column>
            <FormField name={`steps.${index}.type`} rules={{ required: t(labels.required) }}>
              <ActionSelect />
            </FormField>
          </Column>
          <Column>{valueField}</Column>
          <Button onPress={onRemove}>
            <Icon size="sm">
              <X />
            </Icon>
          </Button>
        </Grid>
      )}
      <FormFieldArray name={`steps.${index}.filters`}>
        {({ fields: filterFields, append: appendFilter, remove: removeFilter, watch }) => {
          const stepType = watch(`steps.${index}.type`);

          if (stepType !== 'event') return null;

          return (
            <Grid gap>
              {filterFields.map(
                (
                  { id: filterId, property: initialProperty }: { id: string; property?: string },
                  filterIndex: number,
                ) => (
                  <EventDataFilterRow
                    key={filterId}
                    stepIndex={index}
                    filterIndex={filterIndex}
                    websiteId={websiteId}
                    eventName={eventName}
                    initialProperty={initialProperty}
                    onRemove={() => removeFilter(filterIndex)}
                  />
                ),
              )}
              {hasEventData && (
                <Row>
                  <Button
                    variant="quiet"
                    onPress={() => appendFilter({ property: '', operator: 'eq', value: '' })}
                  >
                    <Icon size="sm">
                      <Plus />
                    </Icon>
                    <Text>{t(labels.filter)}</Text>
                  </Button>
                </Row>
              )}
            </Grid>
          );
        }}
      </FormFieldArray>
    </Column>
  );
}

export function FunnelEditForm({
  id,
  websiteId,
  onSave,
  onClose,
}: {
  id?: string;
  websiteId: string;
  onSave?: () => void;
  onClose?: () => void;
}) {
  const { t, labels } = useMessages();
  const [pasteError, setPasteError] = useState('');
  const { data, isLoading } = useReportQuery(id);
  const { mutateAsync, error, isPending, touch } = useUpdateQuery(`/reports${id ? `/${id}` : ''}`);

  const handleSubmit = async ({
    name,
    ...parameters
  }: {
    name: string;
    [key: string]: unknown;
  }) => {
    await mutateAsync(
      {
        ...data,
        id,
        name,
        type: 'funnel',
        websiteId,
        parameters: {
          ...parameters,
          window:
            parameters.window == null || String(parameters.window).trim() === ''
              ? null
              : Number(parameters.window),
        },
      },
      {
        onSuccess: async () => {
          touch('reports:funnel');
          touch(`report:${id}`);
          onSave?.();
          onClose?.();
        },
      },
    );
  };

  if (id && isLoading) {
    return <Loading placement="absolute" />;
  }

  const defaultValues = {
    name: data?.name || '',
    window: data?.parameters?.window ?? '',
    steps: (data?.parameters?.steps || [{ type: 'path', value: '' }]).map(step => ({
      ...step,
      filters: step.filters || [],
    })),
  };

  return (
    <Form onSubmit={handleSubmit} error={error?.message} defaultValues={defaultValues}>
      <FormField name="name" label={t(labels.name)} rules={{ required: t(labels.required) }}>
        <TextField autoFocus aria-label={t(labels.name)} />
      </FormField>
      <FormField
        name="window"
        label={t(labels.window)}
        rules={{
          validate: value =>
            value == null ||
            String(value).trim() === '' ||
            (Number.isFinite(Number(value)) && Number(value) > 0) ||
            'Enter a positive number of minutes, or leave blank.',
        }}
      >
        <TextField aria-label={t(labels.window)} inputMode="decimal" placeholder="No time limit" />
      </FormField>
      <FormFieldArray
        name="steps"
        label={t(labels.steps)}
        rules={{
          validate: value => value.length > 1 || 'At least two steps are required',
        }}
      >
        {({ fields, append, remove, insert, getValues, setValue, formState }) => {
          return (
            <Grid gap>
              {fields.map(
                ({ id, value: initialEventName }: { id: string; value: string }, index: number) => (
                  <Fragment key={id}>
                    {index > 0 && <ListSeparator />}
                    <StepRow
                      index={index}
                      websiteId={websiteId}
                      initialEventName={initialEventName}
                      onRemove={() => remove(index)}
                      onPasteEvents={lines => {
                        const currentSteps = getValues('steps');
                        if (currentSteps.length + lines.length - 1 > FUNNEL_STEPS_MAX) {
                          setPasteError(
                            `A funnel can contain up to ${FUNNEL_STEPS_MAX} steps. This paste would create ${currentSteps.length + lines.length - 1}. No steps were changed.`,
                          );
                          return false;
                        }
                        setPasteError('');
                        const resetFilters =
                          currentSteps[index].type !== 'event' ||
                          currentSteps[index].value !== lines[0];
                        setValue(`steps.${index}.type`, 'event', { shouldDirty: true });
                        setValue(`steps.${index}.value`, lines[0], {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                        if (resetFilters) {
                          setValue(`steps.${index}.filters`, [], { shouldDirty: true });
                        }
                        if (lines.length > 1)
                          insert(
                            index + 1,
                            lines.slice(1).map(value => ({ type: 'event', value, filters: [] })),
                            { shouldFocus: false },
                          );
                        return true;
                      }}
                    />
                  </Fragment>
                ),
              )}
              {formState.errors.steps?.root?.message && (
                <Text role="alert" className="text-red-500">
                  {String(formState.errors.steps.root.message)}
                </Text>
              )}
              {pasteError && <div role="alert">{pasteError}</div>}
              <ListSeparator />
              <Row>
                <Button
                  onPress={() => append({ type: 'path', value: '', filters: [] })}
                  isDisabled={fields.length >= FUNNEL_STEPS_MAX}
                >
                  <Icon>
                    <Plus />
                  </Icon>
                  <Text>{t(labels.add)}</Text>
                </Button>
              </Row>
            </Grid>
          );
        }}
      </FormFieldArray>
      <FormButtons style={{ paddingBottom: '16px' }}>
        <Button onPress={onClose} isDisabled={isPending}>
          {t(labels.cancel)}
        </Button>
        <FormSubmitButton isDisabled={!!isPending}>{t(labels.save)}</FormSubmitButton>
      </FormButtons>
    </Form>
  );
}
