import React from 'react';
import { useNavigate } from 'react-router-dom';
import StatusScreen from './ui/StatusScreen';
import { t } from '../i18n';

/** Where the link in the confirmation email lands. */
const ConfirmationSuccess: React.FC = () => {
    const navigate = useNavigate();

    return (
        <StatusScreen
            tone="success"
            icon="checkCircle"
            title={t('account.confirmedTitle')}
            actionLabel={t('account.play')}
            onAction={() => navigate('/')}
        />
    );
};

export default ConfirmationSuccess;
