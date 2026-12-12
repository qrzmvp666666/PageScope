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
}: {
  index: number;
  websiteId: string;
  initialEventName?: string;
  onRemove: () => void;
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
          <LookupField
            websiteId={websiteId}
            type={type}
            {...field}
            onValueChange={(v: string) => {
              setEventName(v);
            }}
          />
        );
      }}
    </FormField>
  );

  return (
    <Column gap>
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
        <TextField autoFocus />
      </FormField>
      <FormField
        name="window"
        label={t(labels.window)}
        description="Minutes between steps. Leave blank for no time limit within the selected date range."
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
        {({ fields, append, remove }) => {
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
                    />
                  </Fragment>
                ),
              )}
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
        <FormSubmitButton>{t(labels.save)}</FormSubmitButton>
      </FormButtons>
    </Form>
  );
}
