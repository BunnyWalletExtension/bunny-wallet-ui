import {createSlice} from '@reduxjs/toolkit';
const slice=createSlice({name:'session',initialState:{unlocked:false},reducers:{setUnlocked(state,action:{payload:boolean}){state.unlocked=action.payload;}}});
export const {setUnlocked}=slice.actions;
export default slice.reducer;
