import { Content } from '@patternfly/react-core';
import { useFormikContext } from 'formik';

import type { UserDataSource } from '@osac/types';

import {
  BM_SSH_KEY_FORM_PATH,
  BM_USER_DATA_FORM_PATH,
  type BareMetalInstanceWizardValues,
} from './fields';
import { useTranslation } from '../../../hooks/useTranslation';
import OsacForm from '../../Form/OsacForm';
import SshPublicKeySecretField from '../../Form/SshPublicKeySecretField';
import UserDataField from '../../Form/UserDataField';
import ProvisioningField from '../../ProvisioningWizard/fields/ProvisioningField';

interface BareMetalAccessStepProps {
  catalogUserData?: UserDataSource;
  catalogSshKey?: string;
}

const BareMetalAccessStep = ({ catalogUserData, catalogSshKey }: BareMetalAccessStepProps) => {
  const { t } = useTranslation();
  const { values } = useFormikContext<BareMetalInstanceWizardValues>();
  const requiresSshKey = values.spec.userData.value.source === 'none' && !catalogSshKey;

  return (
    <OsacForm>
      <ProvisioningField name={BM_SSH_KEY_FORM_PATH}>
        {({ valueName, isDisabled }) => (
          <SshPublicKeySecretField
            name={valueName}
            project={values.metadata.project}
            isDisabled={isDisabled}
            isRequired={requiresSshKey}
          />
        )}
      </ProvisioningField>
      {catalogSshKey && !values.spec.sshKey.locked && (
        <Content component="p">
          {t('Leave the SSH public key blank to use the key supplied by the catalog.')}
        </Content>
      )}
      <UserDataField
        name={`${BM_USER_DATA_FORM_PATH}.value`}
        projectName={values.metadata.project}
        isLocked={values.spec.userData.locked}
        catalogUserData={catalogUserData}
      />
    </OsacForm>
  );
};

export default BareMetalAccessStep;
