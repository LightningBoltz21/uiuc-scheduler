import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import axios, { AxiosError, AxiosResponse } from 'axios';

import useFirebaseAuth from '../../data/hooks/useFirebaseAuth';
import { CLOUD_FUNCTION_BASE_URL } from '../../constants';
import { SignedIn } from '../../contexts';
import wakeServer from '../../utils/wakeServer';
import Spinner from '../Spinner';

import './stylesheet.scss';

// eslint-disable-next-line no-shadow
enum LoadingState {
  LOADING,
  SUCCESS,
  ERROR,
}

type HandleInvitationResponse = {
  email: string;
  term: string;
};

interface ServerError extends AxiosError {
  response: ServerErrorResponse;
}

interface ServerErrorResponse extends AxiosResponse {
  data: {
    message: string;
  };
}

const url = `${CLOUD_FUNCTION_BASE_URL}/handleFriendInvitation`;

const handleInvite = async (
  inviteId: string | undefined,
  token: string | void
): Promise<HandleInvitationResponse> => {
  const data = JSON.stringify({
    inviteId,
    token,
  });
  const res = await axios.post<HandleInvitationResponse>(url, `data=${data}`, {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  });

  return res.data;
};

/**
 * The page to go to next. `InvitationAcceptModal` shows the result there,
 * but only if it gets an email and a status.
 */
function getResultPage(
  inviteId: string | undefined,
  status: string,
  { email, term }: Partial<HandleInvitationResponse> = {}
): string {
  const params = new URLSearchParams({ inviteId: inviteId ?? '', status });
  params.set('email', email || 'none');
  if (term) params.set('term', term);
  return `/?${params.toString()}`;
}

export default function InviteBackLink(): React.ReactElement {
  const navigate = useNavigate();

  const { id } = useParams();
  const [state, setState] = useState(LoadingState.LOADING);

  const accountContext = useFirebaseAuth();

  // Many people have to sign in first, so these have time to wake up
  useEffect(() => {
    wakeServer(url);
    // For the friend's schedule, which is shown after that
    wakeServer(`${CLOUD_FUNCTION_BASE_URL}/fetchFriendSchedules`);
  }, []);

  useEffect(() => {
    const handleInviteAsync = async (): Promise<
      HandleInvitationResponse | undefined
    > => {
      if (accountContext.type === 'loaded') {
        const token = await (accountContext.result as SignedIn).getToken();
        return handleInvite(id, token);
      }
      return undefined;
    };

    const { type } = accountContext;

    if (type === 'loaded' && accountContext.result.type === 'signedIn') {
      handleInviteAsync()
        .then((resp) => {
          setState(LoadingState.SUCCESS);
          navigate(getResultPage(id, 'success', resp));
        })
        .catch((err: ServerError) => {
          setState(LoadingState.ERROR);
          // There is no message if the connection dropped or the server crashed
          const status = err.response?.data?.message || 'unknown-error';
          navigate(getResultPage(id, status));
        });
    } else if (type === 'loaded' && accountContext.result.type !== 'signedIn') {
      navigate(getResultPage(id, 'not-logged-in'));
    }
  }, [id, navigate, accountContext.type]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === LoadingState.LOADING) {
    return (
      <div className="Loading">
        <Spinner size="normal" style={{ opacity: 0.6 }} />
        <h4>Loading</h4>
        <div>friend schedule invite</div>
      </div>
    );
  }

  return (
    <div className="EmailInviteConfirmation">
      {state === LoadingState.SUCCESS ? (
        <h1>Congratulations on Adding a New Schedule to your View!</h1>
      ) : (
        <h1>We&apos;ve Encountered an Error, Please Try Again</h1>
      )}
      <p>You are being redirected to our main site, please wait...</p>
      <p>
        If you have not been redirected in 30 seconds, please click the button
        below
      </p>
      <button
        type="button"
        className="continue-button"
        onClick={(): void => {
          navigate('/');
        }}
      >
        Continue
      </button>
    </div>
  );
}
