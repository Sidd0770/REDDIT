import React from 'react'
import { useState } from 'react';
import { Login, loginWithGoogle } from '../services/operations/authAPI';
import { useDispatch } from 'react-redux';
import { setLogin,setUser ,setUserId} from '../services/Slices/loginSlice';

const AuthorLogin = (props) => {
  const dispatch=useDispatch();

  const [password,setPassword]=useState('');
  const [username,setUsername]=useState('');

  const setsignupPage=()=>{
    props.setsignup(true);
    props.setlogin(false);
  }

  const [error,setError]=useState('');

  // Previously the modal closed before the request finished, the request was sent even
  // with empty fields, and a failed login crashed on `res._id`.
  const onSubmit=async(e)=>{
    e.preventDefault();
    if(username==='' || password===''){
      setError('Please fill all the fields');
      return;
    }
    try{
      const user = await Login(username,password);
      dispatch(setUser(user.username));
      dispatch(setUserId(user._id));
      dispatch(setLogin(true));
      props.setlogin(false);
    }catch(err){
      setError(err.message);
    }
  }

  return (

    <div className='w-screen h-screen z-10 flex items-center justify-center absolute top-0 left-0' style={{backgroundColor: 'rgba(0,0,0,0.6)'}}>
      <div className='flex flex-col self-center justify-between text-white bg-black w-[90%] sm:w-[500px] mx-4 py-8 px-6 border border-gray-700 rounded-[2rem] h-auto max-h-[95vh] overflow-y-auto gap-2'>
          
          <h1 className='flex justify-center mt-2 mb-4 text-2xl font-bold'>Log In</h1>
          <h2 className='flex text-center justify-center mb-6 text-sm text-gray-300'>
            By continuing, you agree to our User Agreement and acknowledge that you understand the Privacy Policy.
          </h2>
          
          <div className='flex flex-row justify-center my-1'>
            <button className='p-1 text-black flex bg-white rounded-full w-[70%] m-1'>continue with phone number</button>
          </div>    
          <div className='flex flex-row justify-center my-1'>
            <button onClick={loginWithGoogle} className='p-1 text-black bg-white rounded-full w-[70%] m-1'>continue with Google</button>
          </div>   
          <div className='flex flex-row justify-center my-1'>
            <button className='p-1 text-black bg-white rounded-full w-[70%] m-1'> continue with Apple</button>
          </div>    
            
          
          <div className='flex items-center'>
              <div className="w-[45%] mx-2 h-px bg-gray-300"></div>
              <div >OR</div>
              <div className="w-[45%] mx-2 h-px bg-gray-300"></div>
          </div>

          <div className='flex flex-col justify-center items-center w-full'>
            <input className=' bg-gray-600 m-1 w-[70%] p-2 rounded-full my-2' placeholder='Email or UserName *' 
                  onChange={(e)=>
                    setUsername(e.target.value

                    )} 
                  value={username} 
            />
            <input className=' bg-gray-600 m-1 w-[70%] p-2 rounded-full my-2' placeholder='Password *' 
                  onChange={(e)=>setPassword(e.target.value)} type='password' value={password}
            />
          </div>
          
          <div className='flex flex-col justify-center items-center w-full'>
            <a> Forget Password</a>  
            <p> 
              <span>New to Reddit?</span>
              <a onClick={setsignupPage}> Sign Up</a>
            </p>
          </div>              
          
          {error && <p className='text-center text-red-400 text-sm'>{error}</p>}

          <button onClick={onSubmit} className='flex justify-center my-4 border border-gray-700 p-2 '>
            LOG IN
          </button>

      </div>  
    </div>
  )

}

export default AuthorLogin