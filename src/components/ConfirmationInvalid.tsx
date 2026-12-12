import React from 'react';
import { useNavigate } from 'react-router-dom';
import StatusScreen from './ui/StatusScreen';
import { t } from '../i18n';

const ConfirmationInvalid: React.FC = () => {
    const navigate = useNavigate();

    return (
        <StatusScreen
            tone="error"
            icon="xCircle"
            title={t('account.invalidTitle')}
            message={t('account.invalidMessage')}
            actionLabel={t('account.toSite')}
            onAction={() => navigate('/')}
        />
    );
};

export default ConfirmationInvalid;
