import type { TFunction } from 'i18next';
import * as yup from 'yup';

import type { UserDataSource } from '@osac/types';
import { buildNetworkAttachmentSchemas } from '@osac/ui-components/validation/network-attachment';
import { resourceNameSchema } from '@osac/ui-components/validation/resource-name';
import { userDataSchema } from '@osac/ui-components/validation/user-data';

import type { BareMetalInstanceWizardValues } from './fields';
import { bareMetalTypeDiskImageArchitectureValidationMessage } from '../../DiskImage/utils';

export type BareMetalWizardStepId =
  | 'catalog'
  | 'general'
  | 'configuration'
  | 'networking'
  | 'access'
  | 'review';

const lockedField = (valueSchema: yup.AnySchema) =>
  yup.object({
    value: valueSchema,
    locked: yup.boolean(),
  });

interface CatalogAccessDefaults {
  catalogUserData?: UserDataSource;
  catalogSshKey?: string;
}

const buildBareMetalInstanceFieldDefinitions = (t: TFunction) => {
  return {
    catalogItemReference: yup.object({
      name: yup.string().required(t('catalogProvision.validation.catalogItemRequired')),
      id: yup.string().required(t('catalogProvision.validation.catalogItemRequired')),
    }),
    metadataName: resourceNameSchema(t),
  };
};

/**
 * Builds a Yup schema for one wizard step only.
 *
 * Formik always validates the full form values against `validationSchema`. If this
 * included every step's fields, blur and Next would fail on steps the user has not
 * reached yet. Returning only the active step's fields keeps validation scoped to
 * the current step.
 */
export const buildBareMetalInstanceStepSchema = (
  stepId: BareMetalWizardStepId,
  t: TFunction,
  { catalogUserData, catalogSshKey }: CatalogAccessDefaults = {},
): yup.AnyObjectSchema | undefined => {
  const fields = buildBareMetalInstanceFieldDefinitions(t);

  switch (stepId) {
    case 'catalog':
      return yup.object({
        catalogItemReference: fields.catalogItemReference,
      });
    case 'general':
      return yup.object({
        metadata: yup.object({
          name: fields.metadataName,
        }),
      });
    case 'configuration':
      return yup
        .object({
          instanceTypeArchitecture: yup.string(),
          diskImageArchitectures: yup.array(),
          spec: yup.object({
            instanceType: lockedField(
              yup.object({
                id: yup.string(),
                name: yup.string(),
              }),
            ),
            diskImage: lockedField(
              yup.object({
                id: yup.string().required(t('Disk image is required')),
              }),
            ),
          }),
        })
        .test(
          'bare-metal-type-disk-image-architecture',
          t(
            'Disk image supports {{imageArchitectures}}, instance type uses {{typeArchitecture}}. Select a compatible disk image.',
            { imageArchitectures: '', typeArchitecture: '' },
          ),
          function bareMetalTypeDiskImageArchitecture(values) {
            const root = values as BareMetalInstanceWizardValues | undefined;
            const message = bareMetalTypeDiskImageArchitectureValidationMessage(t, {
              hasInstanceTypeRef: Boolean(root?.spec?.instanceType?.value?.id),
              diskImageId: root?.spec?.diskImage?.value?.id ?? '',
              typeArchitecture: root?.instanceTypeArchitecture ?? '',
              imageArchitectures: root?.diskImageArchitectures ?? [],
            });
            if (!message) {
              return true;
            }

            return this.createError({
              path: 'spec.diskImage.value',
              message,
            });
          },
        );
    case 'networking':
      return buildNetworkingSchema(t);
    case 'access': {
      const authenticationMessage = t('Provide either an SSH public key or user data.');
      return yup.object({
        spec: yup.lazy((spec: BareMetalInstanceWizardValues['spec'] | undefined) => {
          const userData = spec?.userData?.value;
          const noUserData = userData?.source === 'none';
          const selectedUserData =
            userData?.source === 'secret' ? userData.secret : userData?.inline;
          const hasUserData =
            !noUserData && Boolean(selectedUserData?.trim() || catalogUserData?.source.value);
          const authenticationValid = Boolean(
            spec?.sshKey?.value?.trim() || catalogSshKey || hasUserData,
          );
          const sshKeyMessage = noUserData
            ? t('An SSH public key is required when you select No user data.')
            : authenticationMessage;
          return yup.object({
            sshKey: lockedField(
              yup.string().test('authentication-method', sshKeyMessage, () => authenticationValid),
            ),
            userData: lockedField(
              yup.object({
                source: yup
                  .string()
                  .oneOf(['inline', 'secret', 'none'])
                  .required()
                  .test(
                    'authentication-method',
                    authenticationMessage,
                    () => noUserData || authenticationValid,
                  ),
                inline: yup.string().when('source', {
                  is: 'inline',
                  then: () => userDataSchema(t, spec?.guestOsFamily),
                }),
                secret: yup.string(),
              }),
            ),
          });
        }),
      });
    }
    default:
      return undefined;
  }
};

const buildNetworkingSchema = (t: TFunction) => {
  const na = buildNetworkAttachmentSchemas(t);
  return yup.object({
    spec: yup.object({
      networkAttachment: lockedField(
        yup.object({
          useDefaultNetwork: yup.boolean().required(),
          virtualNetwork: na.optionalResourceSelect.when('useDefaultNetwork', {
            is: false,
            then: () => na.requiredVirtualNetwork,
          }),
          subnet: na.optionalResourceSelect.when('useDefaultNetwork', {
            is: false,
            then: () => na.requiredSubnet,
          }),
          securityGroups: na.securityGroupsSchema,
        }),
      ),
      autoExternalIpAttachment: lockedField(yup.boolean().required()),
    }),
  });
};
