import React from 'react';
import { useNavigate } from 'react-router-dom';
import StatusScreen from './ui/StatusScreen';
import { t } from '../i18n';

const DeletionSuccess: React.FC = () => {
    const navigate = useNavigate();

    return (
        <StatusScreen
            tone="success"
            icon="checkCircle"
            title={t('account.deletedTitle')}
            message={t('account.deletedMessage')}
            actionLabel={t('errorPage.home')}
            onAction={() => navigate('/')}
        />
    );
};

export default DeletionSuccess;
