import type { ReactNode } from 'react';
import {
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Flex,
  FlexItem,
  FormGroup,
  Gallery,
  GalleryItem,
  Label,
} from '@patternfly/react-core';
import { useField } from 'formik';

import { Secret, SecretType } from '@osac/types';
import { cel } from '@osac/ui-components/api/cel';

import { getVisibleFieldError } from './fieldError';
import { useShowFieldValidationErrors } from './FieldValidationContext';
import { FileUploadField } from './FileUploadField';
import { FormFieldHelper } from './FormFieldHelper';
import SecretSelectionField from './SecretSelectionField';
import { useTranslation } from '../../hooks/useTranslation';
import type { UserDataSourceKind } from '../ProvisioningWizard/fields/provisioningFieldValue';

interface UserDataFieldProps {
  name: string;
  projectName: string;
  isDisabled?: boolean;
  isRequired?: boolean;
  labelInfo?: ReactNode;
  label?: string;
  inlinePlaceholder?: string;
  secretType?: SecretType.USER_DATA | SecretType.WINDOWS_USER_DATA;
  allowNoUserData?: boolean;
}

interface UserDataSourceOption {
  value: UserDataSourceKind;
  title: string;
  description: string;
}

const UserDataField = ({
  name,
  projectName,
  isDisabled = false,
  isRequired = false,
  labelInfo,
  label,
  inlinePlaceholder,
  secretType = SecretType.USER_DATA,
  allowNoUserData = false,
}: UserDataFieldProps) => {
  const { t } = useTranslation();
  const sourceName = `${name}.source`;
  const secretRefName = `${name}.secret`;
  const inlineName = `${name}.inline`;
  const [{ value }, sourceMeta, sourceHelpers] = useField<UserDataSourceKind>(sourceName);
  const showValidationErrors = useShowFieldValidationErrors();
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
  ];
  if (allowNoUserData && !isDisabled) {
    options.push({
      value: 'none',
      title: t('No user data'),
      description: t('Skip user data for this instance, including any catalog default'),
    });
  }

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
                  isDisabled={isDisabled}
                  onClick={() => {
                    if (!isDisabled) {
                      selectSource(option.value);
                    }
                  }}
                >
                  <CardHeader
                    selectableActions={{
                      selectableActionId: `${cardId}-input`,
                      selectableActionAriaLabelledby: `${cardId}-label`,
                      name: sourceName,
                      variant: 'single',
                      onChange: (_event, checked) => {
                        if (checked && !isDisabled) {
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
          isDisabled={isDisabled}
          asFormGroup={false}
        />
      )}
      {currentSource === 'inline' && (
        <FileUploadField
          name={inlineName}
          fieldId="inline-user-data"
          placeholder={inlinePlaceholder}
          helperText={t('Optional')}
          isDisabled={isDisabled}
        />
      )}
    </>
  );
};

export default UserDataField;
