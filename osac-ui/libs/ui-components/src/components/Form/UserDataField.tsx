import type { ReactNode } from 'react';
import {
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Content,
  Flex,
  FlexItem,
  FormGroup,
  Gallery,
  GalleryItem,
  Label,
  Stack,
  StackItem,
} from '@patternfly/react-core';
import { useField } from 'formik';

import { Secret, SecretType, type UserDataSource } from '@osac/types';
import { cel } from '@osac/ui-components/api/cel';

import { getVisibleFieldError } from './fieldError';
import { useShowFieldValidationErrors } from './FieldValidationContext';
import { FileUploadField } from './FileUploadField';
import { FormFieldHelper } from './FormFieldHelper';
import SecretSelectionField from './SecretSelectionField';
import { useTranslation } from '../../hooks/useTranslation';
import type { UserDataSourceKind } from '../ProvisioningWizard/fields/provisioningFieldValue';
import UserDataDetailValue from '../UserData/UserDataDetailValue';

interface UserDataFieldProps {
  name: string;
  projectName: string;
  isLocked?: boolean;
  catalogUserData?: UserDataSource;
  isRequired?: boolean;
  labelInfo?: ReactNode;
  label?: string;
  inlinePlaceholder?: string;
  secretType?: SecretType.USER_DATA | SecretType.WINDOWS_USER_DATA;
}

interface UserDataSourceOption {
  value: UserDataSourceKind;
  title: string;
  description: string;
}

const UserDataField = ({
  name,
  projectName,
  isLocked = false,
  catalogUserData,
  isRequired = false,
  labelInfo,
  label,
  inlinePlaceholder,
  secretType = SecretType.USER_DATA,
}: UserDataFieldProps) => {
  const { t } = useTranslation();
  const sourceName = `${name}.source`;
  const secretRefName = `${name}.secret`;
  const inlineName = `${name}.inline`;
  const [{ value }, sourceMeta, sourceHelpers] = useField<UserDataSourceKind>(sourceName);
  const showValidationErrors = useShowFieldValidationErrors();

  if (isLocked) {
    return (
      <Stack hasGutter>
        <StackItem>
          <Label>{t('Locked by catalog')}</Label>
        </StackItem>
        <StackItem>
          <UserDataDetailValue userData={catalogUserData} emptyValue={t('No user data')} />
        </StackItem>
      </Stack>
    );
  }

  const currentSource = value ?? 'inline';
  const sourceError = getVisibleFieldError(sourceMeta, showValidationErrors);
  const options: UserDataSourceOption[] = [
    {
      value: 'inline',
      title: t('Enter value'),
      description: t('Upload or paste user data'),
    },
    {
      value: 'secret',
      title: t('Select secret'),
      description:
        secretType === SecretType.WINDOWS_USER_DATA
          ? t('Use a Windows user data secret from this project')
          : t('Use a USER_DATA secret from this project'),
    },
    {
      value: 'none',
      title: t('No user data'),
      description: t('Skip user data for this instance, including any catalog default'),
    },
  ];

  const selectSource = (value: UserDataSourceOption['value']) => {
    void sourceHelpers.setValue(value);
  };

  return (
    <>
      <FormGroup
        role="radiogroup"
        label={label || t('User data')}
        fieldId="user-data-source"
        isRequired={isRequired}
        labelInfo={labelInfo}
      >
        <Gallery hasGutter minWidths={{ default: '30%' }}>
          {options.map((option) => {
            const isSelected = currentSource === option.value;
            const cardId = `user-data-source-${option.value}`;
            return (
              <GalleryItem key={option.value}>
                <Card
                  id={cardId}
                  isCompact
                  isFullHeight
                  isSelectable
                  isSelected={isSelected}
                  onClick={() => selectSource(option.value)}
                >
                  <CardHeader
                    selectableActions={{
                      selectableActionId: `${cardId}-input`,
                      selectableActionAriaLabelledby: `${cardId}-label`,
                      name: sourceName,
                      variant: 'single',
                      onChange: (_event, checked) => {
                        if (checked) {
                          selectSource(option.value);
                        }
                      },
                      hasNoOffset: true,
                      isHidden: true,
                    }}
                  >
                    <span id={`${cardId}-label`} className="pf-v6-screen-reader">
                      {option.title}
                    </span>
                    <CardTitle>
                      <Flex
                        justifyContent={{ default: 'justifyContentSpaceBetween' }}
                        alignItems={{ default: 'alignItemsCenter' }}
                      >
                        <FlexItem>{option.title}</FlexItem>
                        {isSelected && (
                          <FlexItem>
                            <Label color="grey">{t('Selected')}</Label>
                          </FlexItem>
                        )}
                      </Flex>
                    </CardTitle>
                  </CardHeader>
                  <CardBody>{option.description}</CardBody>
                </Card>
              </GalleryItem>
            );
          })}
        </Gallery>
        <FormFieldHelper error={sourceError} fieldId="user-data-source" />
      </FormGroup>
      {currentSource === 'secret' && (
        <SecretSelectionField
          // Discard previous-type options while the new Secret type loads.
          key={secretType}
          label={t('User data secret')}
          filter={cel<Secret>((filter) =>
            filter.and(
              filter.field('metadata.project').equals(projectName),
              filter.field('type').equals(secretType),
            ),
          )}
          name={secretRefName}
          placeholder={t('Select a user data secret')}
          asFormGroup={false}
        />
      )}
      {currentSource === 'inline' && (
        <FileUploadField
          name={inlineName}
          fieldId="inline-user-data"
          placeholder={inlinePlaceholder}
          helperText={t('Optional')}
        />
      )}
      {catalogUserData?.source.case && currentSource !== 'none' && (
        <Content component="p">{t('Leave user data blank to use the catalog default.')}</Content>
      )}
    </>
  );
};

export default UserDataField;
