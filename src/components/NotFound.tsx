import React from 'react';
import { useNavigate } from 'react-router-dom';
import StatusScreen from './ui/StatusScreen';
import { t } from '../i18n';

const NotFound: React.FC = () => {
    const navigate = useNavigate();

    return (
        <StatusScreen
            tone="neutral"
            icon="compass"
            title={t('errorPage.notFoundTitle')}
            message={t('errorPage.notFoundMessage')}
            actionLabel={t('errorPage.home')}
            onAction={() => navigate('/')}
        />
    );
};

export default NotFound;
